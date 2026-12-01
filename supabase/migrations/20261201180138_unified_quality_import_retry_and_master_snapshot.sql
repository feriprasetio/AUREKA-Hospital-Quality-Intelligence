CREATE OR REPLACE FUNCTION aureka_quality.stage_quality_import_batch_rows(p_batch_id uuid, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_batch aureka_quality.quality_import_batches%ROWTYPE;
  v_row jsonb;
  v_count integer := 0;
  v_unchanged integer := 0;
  v_existing aureka_quality.quality_import_batch_rows%ROWTYPE;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT coalesce(aureka_system.password_rotation_complete(),false) THEN RAISE EXCEPTION 'Selesaikan pengamanan akun sebelum impor.' USING ERRCODE='42501'; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_rows)<1 OR jsonb_array_length(p_rows)>250 THEN
    RAISE EXCEPTION 'Setiap pengiriman staging harus berisi 1–250 baris.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_batch
  FROM aureka_quality.quality_import_batches
  WHERE id=p_batch_id AND created_by=v_user
  FOR UPDATE;
  IF NOT FOUND OR v_batch.status<>'staging' THEN
    RAISE EXCEPTION 'Batch impor tidak ditemukan, bukan milik akun ini, atau sudah dikunci.' USING ERRCODE='42501';
  END IF;
  IF NOT aureka_system.has_quality_room_access(v_batch.room_id) THEN
    RAISE EXCEPTION 'Akses unit batch impor tidak lagi tersedia.' USING ERRCODE='42501';
  END IF;
  IF v_batch.import_mode='profiles_only' THEN
    RAISE EXCEPTION 'Batch profil saja tidak menerima baris logbook.' USING ERRCODE='22023';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    IF jsonb_typeof(v_row) IS DISTINCT FROM 'object'
       OR COALESCE(v_row->>'source_key','') !~ '^[a-f0-9]{64}$'
       OR COALESCE(length(btrim(v_row->>'source_sheet')),0) NOT BETWEEN 1 AND 120
       OR COALESCE(v_row->>'source_row','') !~ '^[1-9][0-9]*$'
       OR jsonb_typeof(v_row->'row_payload') IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_row->'row_payload'->'record_payload') IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_row->'row_payload'->'responses') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_row->'row_payload'->'responses')<1 THEN
      RAISE EXCEPTION 'Struktur baris staging tidak valid (sheet, nomor baris, source key, record payload, atau respons).'
        USING ERRCODE='22023';
    END IF;
    SELECT * INTO v_existing FROM aureka_quality.quality_import_batch_rows WHERE batch_id=p_batch_id AND source_key=lower(v_row->>'source_key');
    IF FOUND THEN
      IF v_existing.source_sheet IS DISTINCT FROM btrim(v_row->>'source_sheet') OR v_existing.source_row IS DISTINCT FROM (v_row->>'source_row')::integer OR v_existing.row_payload IS DISTINCT FROM v_row->'row_payload' THEN
        RAISE EXCEPTION 'Pengiriman ulang membawa isi berbeda untuk source key yang sama. Batalkan staging dan buat pratinjau baru.' USING ERRCODE='23505';
      END IF;
      v_unchanged:=v_unchanged+1;
      CONTINUE;
    END IF;
    INSERT INTO aureka_quality.quality_import_batch_rows(
      batch_id,source_key,source_sheet,source_row,row_payload,row_checksum
    ) VALUES (
      p_batch_id,lower(v_row->>'source_key'),btrim(v_row->>'source_sheet'),
      (v_row->>'source_row')::integer,v_row->'row_payload',
      md5((v_row->'row_payload')::text)
    );
    v_count := v_count+1;
  END LOOP;

  IF (SELECT count(*) FROM aureka_quality.quality_import_batch_rows WHERE batch_id=p_batch_id)
     > v_batch.expected_rows THEN
    RAISE EXCEPTION 'Jumlah baris staging melampaui jumlah baris yang diumumkan.' USING ERRCODE='22023';
  END IF;

  UPDATE aureka_quality.quality_import_batches
  SET updated_at=now(),summary_json=summary_json || jsonb_build_object(
    'staged_rows',(SELECT count(*) FROM aureka_quality.quality_import_batch_rows WHERE batch_id=p_batch_id)
  )
  WHERE id=p_batch_id;

  INSERT INTO aureka_quality.quality_import_batch_events(batch_id,event_type,actor_id,detail)
  VALUES (p_batch_id,'rows_staged',v_user,jsonb_build_object('added_rows',v_count,'unchanged_rows',v_unchanged));

  RETURN jsonb_build_object('success',true,'staged_count',v_count+v_unchanged,'added_count',v_count,'unchanged_count',v_unchanged);
END;
$function$;

CREATE OR REPLACE FUNCTION aureka_quality.validate_quality_import_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_batch aureka_quality.quality_import_batches%ROWTYPE;
  v_staged integer := 0;
  v_profile jsonb;
  v_row jsonb;
  v_response jsonb;
  v_code text;
  v_grain text;
  v_errors integer := 0;
  v_missing integer := 0;
  v_master_fingerprint text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT coalesce(aureka_system.password_rotation_complete(),false) THEN RAISE EXCEPTION 'Selesaikan pengamanan akun sebelum impor.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_batch FROM aureka_quality.quality_import_batches
   WHERE id=p_batch_id AND created_by=v_user FOR UPDATE;
  IF NOT FOUND OR v_batch.status NOT IN ('staging','validated') THEN
    RAISE EXCEPTION 'Batch impor tidak ditemukan atau tidak lagi berada pada tahap staging.' USING ERRCODE='42501';
  END IF;
  IF NOT aureka_system.has_quality_room_access(v_batch.room_id) THEN
    RAISE EXCEPTION 'Akses unit batch impor tidak lagi tersedia.' USING ERRCODE='42501';
  END IF;

  IF v_batch.status='validated' THEN
    RETURN jsonb_build_object('success',true,'batch_id',p_batch_id,'status','validated','staged_rows',v_batch.expected_rows,'profile_count',jsonb_array_length(v_batch.profile_payload),'replayed',true);
  END IF;

  SELECT count(*) INTO v_staged
  FROM aureka_quality.quality_import_batch_rows WHERE batch_id=p_batch_id;
  IF v_staged<>v_batch.expected_rows THEN
    RAISE EXCEPTION 'Jumlah baris belum lengkap: diharapkan %, diterima %.',v_batch.expected_rows,v_staged USING ERRCODE='22023';
  END IF;

  IF v_batch.import_mode IN ('profiles_and_data','profiles_only') THEN
    IF NOT aureka_system.is_superadmin() THEN
      RAISE EXCEPTION 'Role Superadmin diperlukan untuk validasi sinkronisasi profil.' USING ERRCODE='42501';
    END IF;
    IF jsonb_array_length(v_batch.profile_payload)<1 THEN
      RAISE EXCEPTION 'Sheet profil tidak boleh kosong.' USING ERRCODE='22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_batch.profile_payload) p
      WHERE jsonb_typeof(p)<>'object'
        OR COALESCE(length(btrim(p->>'code')),0)=0
        OR COALESCE(length(btrim(p->>'title')),0)=0
        OR COALESCE(p->>'room_id','') !~ '^[0-9]+$'
        OR (p->>'room_id')::bigint<>v_batch.room_id
        OR COALESCE(p->>'measurement_grain','') NOT IN ('patient_episode','provider_day','daily_metric','event','activity','aggregate')
        OR jsonb_typeof(p->'schema_json')<>'object'
        OR jsonb_typeof(p->'options_json')<>'array'
    ) THEN
      RAISE EXCEPTION 'Ada profil tidak lengkap: kode, judul, unit, grain, schema JSON, dan opsi JSON wajib valid.' USING ERRCODE='22023';
    END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(v_batch.profile_payload))
       <> (SELECT count(DISTINCT upper(btrim(p->>'code'))) FROM jsonb_array_elements(v_batch.profile_payload) p) THEN
      RAISE EXCEPTION 'Kode indikator ganda ditemukan pada sheet Profil Indikator.' USING ERRCODE='23505';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_batch.profile_payload) p,
        LATERAL jsonb_array_elements(p->'options_json') o
      WHERE nullif(o->>'code','') IS NOT NULL
        AND (o->>'code') !~ '^[1-3]$'
    ) THEN
      RAISE EXCEPTION 'Kode opsi klasifikasi harus 1, 2, atau 3; perbaiki sheet Opsi Indikator.' USING ERRCODE='22023';
    END IF;
  END IF;

  IF v_batch.import_mode IN ('profiles_and_data','data_only') THEN
    FOR v_row IN
      SELECT row_payload FROM aureka_quality.quality_import_batch_rows
      WHERE batch_id=p_batch_id ORDER BY source_row,id
    LOOP
      IF jsonb_typeof(v_row->'record_payload')<>'object'
         OR jsonb_typeof(v_row->'responses')<>'array'
         OR jsonb_array_length(v_row->'responses')<1
         OR COALESCE(v_row->'record_payload'->>'room_id','') !~ '^[0-9]+$'
         OR (v_row->'record_payload'->>'room_id')::bigint<>v_batch.room_id
         OR COALESCE(v_row->'record_payload'->>'profile_year','') !~ '^[0-9]{4}$'
         OR (v_row->'record_payload'->>'profile_year')::integer<>v_batch.profile_year
         OR COALESCE(v_row->'record_payload'->>'measurement_grain','') NOT IN ('patient_episode','provider_day','daily_metric','event','activity','aggregate')
         OR COALESCE(v_row->'record_payload'->>'status','ready') NOT IN ('draft','ready','reopened') THEN
        v_errors:=v_errors+1;
        EXIT;
      END IF;

      IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_row->'responses') x GROUP BY btrim(coalesce(x->>'indicator_code','')) HAVING count(*)>1) THEN
        RAISE EXCEPTION 'Indikator yang sama muncul lebih dari satu kali pada satu record staging.' USING ERRCODE='23505';
      END IF;
      FOR v_response IN SELECT value FROM jsonb_array_elements(v_row->'responses')
      LOOP
        v_code:=btrim(COALESCE(v_response->>'indicator_code',''));
        IF v_code='' THEN v_errors:=v_errors+1; EXIT; END IF;
        IF nullif(v_response->>'response_code','') IS NOT NULL
           AND (v_response->>'response_code') !~ '^[1-3]$' THEN
          v_errors:=v_errors+1; EXIT;
        END IF;

        IF v_batch.import_mode='profiles_and_data' THEN
          IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(v_batch.profile_payload) p
            WHERE p->>'code'=v_code
              AND p->>'measurement_grain'=v_row->'record_payload'->>'measurement_grain'
          ) THEN
            v_errors:=v_errors+1; EXIT;
          END IF;
        ELSE
          IF NOT EXISTS (
            SELECT 1 FROM aureka_quality.indicator_profiles ip
            WHERE ip.room_id=v_batch.room_id AND ip.profile_year=v_batch.profile_year
              AND ip.code=v_code AND ip.is_active=true AND ip.status='published'
              AND ip.measurement_grain=v_row->'record_payload'->>'measurement_grain'
          ) THEN
            v_errors:=v_errors+1; EXIT;
          END IF;
        END IF;
      END LOOP;
      IF v_errors>0 THEN EXIT; END IF;
    END LOOP;

    IF v_errors>0 THEN
      RAISE EXCEPTION 'Validasi data gagal pada satu atau lebih baris: grain, respons, kode indikator, atau kode respons tidak sesuai profil.' USING ERRCODE='22023';
    END IF;

    IF v_batch.data_mode='append' AND EXISTS (
      SELECT 1
      FROM aureka_quality.quality_import_batch_rows br
      JOIN aureka_quality.quality_import_source_rows sr
        ON sr.room_id=v_batch.room_id AND sr.profile_year=v_batch.profile_year
       AND sr.importer_key=v_batch.importer_key AND sr.source_key=br.source_key
      WHERE br.batch_id=p_batch_id
    ) THEN
      RAISE EXCEPTION 'Sebagian baris sudah pernah diimpor. Gunakan mode Upsert hanya untuk memperbarui catatan yang belum tervalidasi.' USING ERRCODE='23505';
    END IF;

    IF v_batch.data_mode='upsert' AND EXISTS (
      SELECT 1
      FROM aureka_quality.quality_import_batch_rows br
      JOIN aureka_quality.quality_import_source_rows sr
        ON sr.room_id=v_batch.room_id AND sr.profile_year=v_batch.profile_year
       AND sr.importer_key=v_batch.importer_key AND sr.source_key=br.source_key
      JOIN aureka_quality.quality_records qr ON qr.id=sr.record_id
      WHERE br.batch_id=p_batch_id AND qr.status NOT IN ('draft','ready','reopened')
    ) THEN
      RAISE EXCEPTION 'Upsert ditolak karena setidaknya satu catatan sudah tervalidasi atau diarsipkan. Koreksi data sumber melalui proses revisi resmi.' USING ERRCODE='55000';
    END IF;
  END IF;

  SELECT md5(coalesce(jsonb_agg(jsonb_build_array(ip.id,ip.version,ip.updated_at,ip.options_json,ip.schema_json) ORDER BY ip.id),'[]'::jsonb)::text) INTO v_master_fingerprint FROM aureka_quality.indicator_profiles ip WHERE ip.room_id=v_batch.room_id AND ip.profile_year=v_batch.profile_year AND ip.is_active AND ip.status='published';
  UPDATE aureka_quality.quality_import_batches
  SET status='validated',updated_at=now(),
      summary_json=summary_json || jsonb_build_object(
        'staged_rows',v_staged,
        'profile_count',jsonb_array_length(profile_payload),
        'validated_at',now(),'master_fingerprint',v_master_fingerprint
      )
  WHERE id=p_batch_id;

  INSERT INTO aureka_quality.quality_import_batch_events(batch_id,event_type,actor_id,detail)
  VALUES (p_batch_id,'validated',v_user,jsonb_build_object('rows',v_staged));

  RETURN jsonb_build_object('success',true,'batch_id',p_batch_id,'status','validated',
    'staged_rows',v_staged,'profile_count',jsonb_array_length(v_batch.profile_payload));
END;
$function$;

CREATE OR REPLACE FUNCTION aureka_quality.commit_quality_import_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '0'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_batch aureka_quality.quality_import_batches%ROWTYPE;
  v_row record;
  v_response jsonb;
  v_responses jsonb;
  v_attributions jsonb;
  v_record_payload jsonb;
  v_profile_id uuid;
  v_existing_record uuid;
  v_record_id uuid;
  v_source_found boolean;
  v_rows integer:=0;
  v_profile_result jsonb;
  v_code text;
  v_master_fingerprint text;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT coalesce(aureka_system.password_rotation_complete(),false) THEN RAISE EXCEPTION 'Selesaikan pengamanan akun sebelum impor.' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_batch FROM aureka_quality.quality_import_batches
   WHERE id=p_batch_id AND created_by=v_user FOR UPDATE;
  IF NOT FOUND OR v_batch.status NOT IN ('validated','committed') THEN
    RAISE EXCEPTION 'Batch belum lolos validasi atau bukan milik akun ini.' USING ERRCODE='42501';
  END IF;
  IF NOT aureka_system.has_quality_room_access(v_batch.room_id) THEN
    RAISE EXCEPTION 'Akses unit batch impor tidak lagi tersedia.' USING ERRCODE='42501';
  END IF;
  IF v_batch.status='committed' THEN
    RETURN jsonb_build_object('success',true,'batch_id',p_batch_id,'status','committed','imported_rows',coalesce((v_batch.summary_json->>'committed_rows')::integer,v_batch.expected_rows),'profile_count',jsonb_array_length(v_batch.profile_payload),'profile_result',coalesce(v_batch.summary_json->'profile_result','{}'::jsonb),'replayed',true);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('aureka_quality.workbook_import:'||v_batch.room_id::text||':'||v_batch.profile_year::text,0));
  PERFORM ip.id FROM aureka_quality.indicator_profiles ip WHERE ip.room_id=v_batch.room_id AND ip.profile_year=v_batch.profile_year AND ip.is_active AND ip.status='published' ORDER BY ip.id FOR SHARE;
  SELECT md5(coalesce(jsonb_agg(jsonb_build_array(ip.id,ip.version,ip.updated_at,ip.options_json,ip.schema_json) ORDER BY ip.id),'[]'::jsonb)::text) INTO v_master_fingerprint FROM aureka_quality.indicator_profiles ip WHERE ip.room_id=v_batch.room_id AND ip.profile_year=v_batch.profile_year AND ip.is_active AND ip.status='published';
  IF v_batch.summary_json->>'master_fingerprint' IS DISTINCT FROM v_master_fingerprint THEN
    RAISE EXCEPTION 'Master indikator berubah setelah validasi. Batalkan batch dan buat pratinjau baru.' USING ERRCODE='55000';
  END IF;
  IF v_batch.import_mode IN ('profiles_and_data','profiles_only') THEN
    IF NOT aureka_system.is_superadmin() THEN
      RAISE EXCEPTION 'Superadmin diperlukan untuk menerapkan profil indikator.' USING ERRCODE='42501';
    END IF;
    v_profile_result:=aureka_quality.replace_indicator_profile_set(
      v_batch.profile_year,v_batch.room_id,v_batch.profile_payload
    );
  END IF;

  FOR v_row IN
    SELECT br.* FROM aureka_quality.quality_import_batch_rows br
    WHERE br.batch_id=p_batch_id ORDER BY br.source_row,br.id
  LOOP
    v_existing_record:=NULL;
    v_source_found:=false;
    SELECT sr.record_id INTO v_existing_record
      FROM aureka_quality.quality_import_source_rows sr
     WHERE sr.room_id=v_batch.room_id AND sr.profile_year=v_batch.profile_year
       AND sr.importer_key=v_batch.importer_key AND sr.source_key=v_row.source_key
     FOR UPDATE;
    v_source_found:=FOUND;

    IF v_source_found AND v_batch.data_mode='append' THEN
      RAISE EXCEPTION 'Duplikasi source key ditemukan saat commit. Tidak ada bagian batch yang disimpan.' USING ERRCODE='23505';
    END IF;
    IF v_source_found AND v_existing_record IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM aureka_quality.quality_records qr
        WHERE qr.id=v_existing_record AND qr.room_id=v_batch.room_id
          AND qr.status IN ('draft','ready','reopened')
      ) THEN
        RAISE EXCEPTION 'Upsert hanya diizinkan untuk catatan draft/ready/reopened. Catatan tervalidasi/arsip tidak dapat ditimpa.' USING ERRCODE='55000';
      END IF;
    END IF;

    v_record_payload:=v_row.row_payload->'record_payload';
    v_record_payload:=v_record_payload || jsonb_build_object(
      'room_id',v_batch.room_id,'profile_year',v_batch.profile_year
    );
    v_responses:='[]'::jsonb;

    FOR v_response IN SELECT value FROM jsonb_array_elements(v_row.row_payload->'responses')
    LOOP
      v_code:=btrim(COALESCE(v_response->>'indicator_code',''));
      SELECT ip.id INTO v_profile_id
        FROM aureka_quality.indicator_profiles ip
       WHERE ip.room_id=v_batch.room_id AND ip.profile_year=v_batch.profile_year
         AND ip.code=v_code AND ip.is_active=true AND ip.status='published'
       ORDER BY ip.version DESC,ip.updated_at DESC,ip.created_at DESC
       LIMIT 1;
      IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'Profil indikator % tidak aktif/tidak ditemukan saat commit. Seluruh batch dibatalkan.',v_code USING ERRCODE='23503';
      END IF;
      v_responses:=v_responses || jsonb_build_array(
        (v_response - 'indicator_code') || jsonb_build_object('indicator_id',v_profile_id)
      );
    END LOOP;

    v_attributions:=COALESCE(v_row.row_payload->'attributions','[]'::jsonb);
    IF v_existing_record IS NOT NULL
       AND jsonb_typeof(v_attributions)='array'
       AND jsonb_array_length(v_attributions)=0 THEN
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'staff_id',sta.staff_id,
        'field_key',sta.field_key,
        'attribution_type',sta.attribution_type
      ) ORDER BY sta.field_key,sta.staff_id),'[]'::jsonb)
      INTO v_attributions
      FROM aureka_quality.quality_record_staff_attributions sta
      WHERE sta.record_id=v_existing_record;
    END IF;

    v_record_id:=aureka_quality.save_quality_logbook(
      v_existing_record,v_record_payload,v_responses,v_attributions
    );

    IF v_source_found THEN
      UPDATE aureka_quality.quality_import_source_rows
         SET record_id=v_record_id,batch_id=p_batch_id,
             source_sheet=v_row.source_sheet,source_row=v_row.source_row,
             file_sha256=v_batch.file_sha256,updated_at=now()
       WHERE room_id=v_batch.room_id AND profile_year=v_batch.profile_year
         AND importer_key=v_batch.importer_key AND source_key=v_row.source_key;
    ELSE
      INSERT INTO aureka_quality.quality_import_source_rows(
        room_id,profile_year,importer_key,source_key,source_sheet,source_row,
        file_sha256,record_id,batch_id
      ) VALUES (
        v_batch.room_id,v_batch.profile_year,v_batch.importer_key,v_row.source_key,
        v_row.source_sheet,v_row.source_row,v_batch.file_sha256,v_record_id,p_batch_id
      );
    END IF;
    v_rows:=v_rows+1;
  END LOOP;

  UPDATE aureka_quality.quality_import_batches
  SET status='committed',committed_by=v_user,committed_at=now(),updated_at=now(),
      summary_json=summary_json || jsonb_build_object(
        'committed_rows',v_rows,'committed_at',now(),
        'profile_result',COALESCE(v_profile_result,'{}'::jsonb)
      )
  WHERE id=p_batch_id;

  INSERT INTO aureka_quality.quality_import_batch_events(batch_id,event_type,actor_id,detail)
  VALUES (p_batch_id,'committed',v_user,jsonb_build_object(
    'rows',v_rows,'profiles',jsonb_array_length(v_batch.profile_payload),
    'data_mode',v_batch.data_mode
  ));

  RETURN jsonb_build_object('success',true,'batch_id',p_batch_id,'status','committed',
    'imported_rows',v_rows,'profile_count',jsonb_array_length(v_batch.profile_payload),
    'profile_result',COALESCE(v_profile_result,'{}'::jsonb));
END;
$function$;
NOTIFY pgrst,'reload schema';
