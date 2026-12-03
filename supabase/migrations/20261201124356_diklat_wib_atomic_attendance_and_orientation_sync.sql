CREATE OR REPLACE FUNCTION aureka_system.reserve_in_house_training_certificate(p_event_id uuid, p_participant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'aureka_system', 'auth'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_event aureka_system.education_events%rowtype;
  v_participant aureka_system.education_participants%rowtype;
  v_certificate aureka_system.education_certificates%rowtype;
  v_year integer;
  v_number integer;
  v_certificate_number text;
begin
  if v_user_id is null or not aureka_system.can_manage_education() then
    raise exception 'Role tidak memiliki kewenangan menerbitkan sertifikat In House Training.'
      using errcode = '42501';
  end if;

  select * into v_event
    from aureka_system.education_events
   where id = p_event_id
     and event_type = 'in_house_training'
     and status in ('published', 'ongoing', 'completed');
  if not found or not aureka_system.can_access_room_or_global(v_event.room_id) then
    raise exception 'Kegiatan In House Training tidak ditemukan atau di luar ruang lingkup akses.'
      using errcode = 'P0002';
  end if;

  select * into v_participant
    from aureka_system.education_participants
   where id = p_participant_id
     and event_id = p_event_id
     and participant_type = 'staff'
     and staff_id is not null
     and status = 'completed'
   for update;
  if not found then
    raise exception 'Peserta harus berasal dari direktori tenaga kerja dan telah dikonfirmasi hadir.'
      using errcode = 'P0002';
  end if;

  if not exists(select 1 from aureka_system.education_attendance a where a.event_id=p_event_id and a.participant_id=p_participant_id and a.attendance_status='hadir') then raise exception 'Presensi hadir belum tercatat.' using errcode='22023'; end if;
  select * into v_certificate
    from aureka_system.education_certificates
   where event_id = p_event_id
     and participant_id = p_participant_id
     and revoked_at is null
   for update;
  if found then
    return jsonb_build_object(
      'id', v_certificate.id,
      'certificate_number', v_certificate.certificate_number,
      'verification_code', v_certificate.verification_code,
      'issue_date', v_certificate.issue_date,
      'object_path', v_certificate.object_path,
      'file_sha256', v_certificate.file_sha256
    );
  end if;

  v_year := extract(year from v_event.start_at at time zone 'Asia/Pontianak')::integer;
  insert into aureka_system.education_certificate_counters(certificate_year, last_number)
  values (v_year, 1)
  on conflict (certificate_year)
  do update set last_number = aureka_system.education_certificate_counters.last_number + 1
  returning last_number into v_number;

  v_certificate_number := 'IHT/' || v_year::text || '/' || lpad(v_number::text, 4, '0');
  insert into aureka_system.education_certificates(
    event_id, participant_id, certificate_number, issue_date, competency_result, issued_by
  )
  values (
    p_event_id, p_participant_id, v_certificate_number, (now() at time zone 'Asia/Pontianak')::date,
    'In House Training', v_user_id
  )
  returning * into v_certificate;

  return jsonb_build_object(
    'id', v_certificate.id,
    'certificate_number', v_certificate.certificate_number,
    'verification_code', v_certificate.verification_code,
    'issue_date', v_certificate.issue_date,
    'object_path', v_certificate.object_path,
    'file_sha256', v_certificate.file_sha256
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION aureka_system.reserve_student_orientation_certificate(p_event_id uuid, p_participant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'aureka_system', 'auth'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_event aureka_system.education_events%rowtype;
  v_participant aureka_system.education_participants%rowtype;
  v_source aureka_quality.quality_records%rowtype;
  v_certificate aureka_system.education_certificates%rowtype;
  v_form jsonb;
  v_year integer;
  v_number integer;
  v_certificate_number text;
begin
  if v_user_id is null or not aureka_system.can_manage_education()
     or not aureka_system.can_access_room_or_global(30) then
    raise exception 'Role tidak memiliki kewenangan menerbitkan sertifikat Orientasi Mahasiswa.'
      using errcode = '42501';
  end if;

  select * into v_event
    from aureka_system.education_events
   where id = p_event_id
     and event_type = 'orientasi_mahasiswa'
     and room_id = 30
     and status in ('published', 'ongoing', 'completed');
  if not found then
    raise exception 'Kegiatan Orientasi Mahasiswa tidak ditemukan atau belum dipublikasikan.'
      using errcode = 'P0002';
  end if;

  select * into v_participant
    from aureka_system.education_participants
   where id = p_participant_id
     and event_id = p_event_id
     and participant_type = 'student'
     and source_quality_record_id is not null and status <> 'cancelled'
   for update;
  if not found then
    raise exception 'Peserta belum tertaut ke laporan Tim Koordinasi Pendidikan.'
      using errcode = 'P0002';
  end if;
  select * into v_source
    from aureka_quality.quality_records
   where id = v_participant.source_quality_record_id
     and room_id = 30
     and measurement_grain = 'activity'
     and profile_year = extract(year from v_event.start_at at time zone 'Asia/Pontianak')::integer
     and status <> 'archived'
     and archived_at is null;
  if not found then
    raise exception 'Rekam sumber Tim Koordinasi Pendidikan sudah tidak aktif atau tidak sesuai tahun kegiatan.'
      using errcode = '23503';
  end if;
  v_form := coalesce(v_source.core_data->'form_fields', v_source.core_data->'form_data', '{}'::jsonb);
  if nullif(trim(v_form->>'Nama Mahasiswa'), '') is null then
    raise exception 'Nama mahasiswa pada laporan sumber belum tersedia.'
      using errcode = '22023';
  end if;

  if v_participant.signed_date is null or cardinality(v_participant.materials) < 1
     or nullif(trim(v_participant.activity_name), '') is null
     or nullif(trim(v_participant.period_label), '') is null then
    raise exception 'Tanggal tanda tangan, kegiatan, periode, dan minimal satu materi wajib dilengkapi.'
      using errcode = '22023';
  end if;

  select * into v_certificate
    from aureka_system.education_certificates
   where event_id = p_event_id
     and participant_id = p_participant_id
     and revoked_at is null
   for update;
  if found then
    return jsonb_build_object(
      'id', v_certificate.id,
      'certificate_number', v_certificate.certificate_number,
      'verification_code', v_certificate.verification_code,
      'issue_date', v_certificate.issue_date,
      'object_path', v_certificate.object_path,
      'file_sha256', v_certificate.file_sha256
    );
  end if;

  v_year := extract(year from v_participant.signed_date)::integer;
  insert into aureka_system.education_certificate_counters(certificate_year, last_number)
  values (v_year, 1)
  on conflict (certificate_year)
  do update set last_number = aureka_system.education_certificate_counters.last_number + 1
  returning last_number into v_number;

  v_certificate_number := 'OM/' || v_year::text || '/' || lpad(v_number::text, 4, '0');
  insert into aureka_system.education_certificates(
    event_id, participant_id, certificate_number, issue_date, competency_result, issued_by
  )
  values (
    p_event_id, p_participant_id, v_certificate_number, v_participant.signed_date,
    'Orientasi Mahasiswa', v_user_id
  )
  returning * into v_certificate;

  return jsonb_build_object(
    'id', v_certificate.id,
    'certificate_number', v_certificate.certificate_number,
    'verification_code', v_certificate.verification_code,
    'issue_date', v_certificate.issue_date,
    'object_path', v_certificate.object_path,
    'file_sha256', v_certificate.file_sha256
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION aureka_system.freeze_browser_certificate_snapshot(p_certificate_id uuid, p_snapshot jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_certificate aureka_system.education_certificates%ROWTYPE;
  v_room bigint;
  v_hash text;
  v_event aureka_system.education_events%rowtype;
  v_participant aureka_system.education_participants%rowtype;
  v_data jsonb;
  v_snapshot jsonb;
BEGIN
  IF v_actor IS NULL OR NOT aureka_system.can_manage_education() THEN
    RAISE EXCEPTION 'Akses penerbitan sertifikat ditolak.' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_certificate
  FROM aureka_system.education_certificates c
  WHERE c.id=p_certificate_id AND c.issued_by=v_actor AND c.revoked_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sertifikat tidak ada atau penerbit tidak berwenang.' USING ERRCODE='42501';
  END IF;
  SELECT room_id INTO v_room FROM aureka_system.education_events WHERE id=v_certificate.event_id;
  IF NOT aureka_system.can_access_room_or_global(v_room) THEN
    RAISE EXCEPTION 'Kegiatan di luar ruang lingkup akses.' USING ERRCODE='42501';
  END IF;
  IF v_certificate.render_snapshot IS NOT NULL THEN
    RETURN jsonb_build_object('snapshot',v_certificate.render_snapshot,
      'sha256',v_certificate.render_snapshot_sha256,'already_frozen',true);
  END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot)<>'object'
    OR octet_length(p_snapshot::text)>65536
    OR COALESCE(p_snapshot->>'kind','') NOT IN ('in_house_training','student_orientation')
    OR COALESCE(p_snapshot->>'event_id','') <> v_certificate.event_id::text
    OR COALESCE(p_snapshot->>'participant_id','') <> v_certificate.participant_id::text
    OR jsonb_typeof(p_snapshot->'layout')<>'object'
    OR jsonb_typeof(p_snapshot->'data')<>'object' THEN
    RAISE EXCEPTION 'Manifest sertifikat lokal tidak valid.' USING ERRCODE='22023';
  END IF;

  SELECT * INTO v_event FROM aureka_system.education_events WHERE id=v_certificate.event_id;
  SELECT * INTO v_participant FROM aureka_system.education_participants WHERE id=v_certificate.participant_id AND event_id=v_certificate.event_id;
  IF NOT FOUND OR v_participant.status='cancelled' OR v_event.status='cancelled' THEN RAISE EXCEPTION 'Peserta atau kegiatan tidak aktif.' USING ERRCODE='22023'; END IF;
  IF v_event.event_type='in_house_training' AND p_snapshot->>'kind'='in_house_training' AND v_participant.status='completed' AND EXISTS(SELECT 1 FROM aureka_system.education_attendance a WHERE a.event_id=v_event.id AND a.participant_id=v_participant.id AND a.attendance_status='hadir') THEN
    v_data:=jsonb_build_object('event',jsonb_build_object('id',v_event.id,'event_code',v_event.event_code,'title',v_event.title,'topic',v_event.topic,'organizer',v_event.organizer,'room_id',v_event.room_id,'start_at',v_event.start_at,'end_at',v_event.end_at,'venue',v_event.venue,'instructor_json',v_event.instructor_json,'learning_objectives',v_event.learning_objectives,'status',v_event.status),'participant',jsonb_build_object('id',v_participant.id,'event_id',v_participant.event_id,'participant_type',v_participant.participant_type,'staff_id',v_participant.staff_id,'full_name',v_participant.full_name,'participant_code',v_participant.participant_code,'profession_or_program',v_participant.profession_or_program,'room_id',v_participant.room_id,'status',v_participant.status));
  ELSIF v_event.event_type='orientasi_mahasiswa' AND p_snapshot->>'kind'='student_orientation' AND v_participant.signed_date IS NOT NULL AND cardinality(v_participant.materials)>0 AND EXISTS(SELECT 1 FROM aureka_quality.quality_records q WHERE q.id=v_participant.source_quality_record_id AND q.room_id=30 AND q.measurement_grain='activity' AND q.profile_year=extract(year from v_event.start_at at time zone 'Asia/Pontianak') AND q.archived_at is null AND q.status<>'archived') THEN
    v_data:=jsonb_build_object('name',v_participant.full_name,'profession',v_participant.profession_or_program,'campus',v_participant.institution,'saved',jsonb_build_object('id',v_participant.id,'event_id',v_participant.event_id,'participant_type',v_participant.participant_type,'source_quality_record_id',v_participant.source_quality_record_id,'full_name',v_participant.full_name,'institution',v_participant.institution,'profession_or_program',v_participant.profession_or_program,'participant_role',v_participant.participant_role,'activity_name',v_participant.activity_name,'period_label',v_participant.period_label,'signed_date',v_participant.signed_date,'materials',v_participant.materials,'orientation_notes','','status',v_participant.status));
  ELSE RAISE EXCEPTION 'Jenis atau kelayakan sertifikat tidak sesuai register.' USING ERRCODE='22023'; END IF;
  v_snapshot:=jsonb_build_object('kind',p_snapshot->>'kind','event_id',v_event.id,'participant_id',v_participant.id,'layout',p_snapshot->'layout','data',v_data,'verification_event_title',v_event.title,'verification_event_date',v_event.start_at);
  v_hash := encode(pg_catalog.sha256(pg_catalog.convert_to(v_snapshot::text,'UTF8')),'hex');
  UPDATE aureka_system.education_certificates
  SET render_snapshot=v_snapshot,render_snapshot_sha256=v_hash,
      object_path=NULL,file_sha256=NULL
  WHERE id=v_certificate.id;

  RETURN jsonb_build_object('snapshot',v_snapshot,'sha256',v_hash,'already_frozen',false);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.aureka_verify_education_certificate(p_verification_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_code text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_verification_code,'')));
  v_cert aureka_system.education_certificates%rowtype;
  v_name text;
  v_title text;
  v_type text;
  v_start timestamptz;
begin
  if length(v_code) < 25 or length(v_code) > 70 or v_code !~ '^CERT-[A-Z0-9]+$' then
    return jsonb_build_object('status','not_found','valid',false);
  end if;
  select * into v_cert
    from aureka_system.education_certificates c
   where c.verification_code=v_code
   limit 1;
  if not found then
    return jsonb_build_object('status','not_found','valid',false);
  end if;
  if v_cert.revoked_at is not null then
    return jsonb_build_object('status','revoked','valid',false,'certificate_number',v_cert.certificate_number);
  end if;
  if v_cert.render_snapshot is null or v_cert.render_snapshot_sha256 is null then
    return jsonb_build_object('status','not_ready','valid',false);
  end if;
  select p.full_name, e.title, e.event_type, e.start_at
    into v_name, v_title, v_type, v_start
    from aureka_system.education_participants p
    join aureka_system.education_events e on e.id=p.event_id
   where p.id=v_cert.participant_id and p.event_id=v_cert.event_id;
  if not found then
    return jsonb_build_object('status','not_ready','valid',false);
  end if;
  return jsonb_build_object(
    'status','valid','valid',true,'certificate_number',v_cert.certificate_number,
    'recipient_name',coalesce(v_cert.render_snapshot#>>'{data,participant,full_name}',v_cert.render_snapshot#>>'{data,name}',v_name),'event_title',coalesce(v_cert.render_snapshot->>'verification_event_title',v_title),'event_type',v_type,
    'event_date',coalesce(v_cert.render_snapshot->>'verification_event_date',v_start::text),'issue_date',v_cert.issue_date,
    'issued_at',v_cert.issued_at,'manifest_sha256',v_cert.render_snapshot_sha256,
    'issuer','UPT RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak',
    'signature_type','AUREKA register verification (not a certified electronic signature)'
  );
end;
$function$
;

-- Atomic attendance and status update; existing attendance cannot be duplicated.
CREATE OR REPLACE FUNCTION aureka_system.confirm_iht_attendance(p_event_id uuid,p_participant_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e aureka_system.education_events%rowtype; p aureka_system.education_participants%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT aureka_system.can_manage_education() THEN RAISE EXCEPTION 'Akses presensi ditolak.' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM aureka_system.education_events WHERE id=p_event_id AND event_type='in_house_training' AND status IN ('published','ongoing','completed') FOR UPDATE;
 IF NOT FOUND OR NOT aureka_system.can_access_room_or_global(e.room_id) THEN RAISE EXCEPTION 'Kegiatan di luar cakupan.' USING ERRCODE='42501'; END IF;
 IF e.start_at>now() THEN RAISE EXCEPTION 'Presensi belum dapat dikonfirmasi sebelum kegiatan dimulai.' USING ERRCODE='22023'; END IF;
 SELECT * INTO p FROM aureka_system.education_participants WHERE id=p_participant_id AND event_id=e.id AND participant_type='staff' AND staff_id IS NOT NULL AND status<>'cancelled' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Peserta tidak ditemukan atau dibatalkan.' USING ERRCODE='22023'; END IF;
 INSERT INTO aureka_system.education_attendance(event_id,participant_id,attendance_status,attended_minutes,checked_by,session_label)
 VALUES(e.id,p.id,'hadir',0,auth.uid(),'Kegiatan utama')
 ON CONFLICT(participant_id,session_label) DO UPDATE SET attendance_status='hadir',checked_by=auth.uid(),checked_at=now()
 WHERE education_attendance.event_id=e.id;
 UPDATE aureka_system.education_participants SET status='completed' WHERE id=p.id AND event_id=e.id;
 RETURN jsonb_build_object('success',true);
END $$;
REVOKE ALL ON FUNCTION aureka_system.confirm_iht_attendance(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_system.confirm_iht_attendance(uuid,uuid) TO authenticated;

-- Register existing orientation records in one operation, without changing logbook status.
CREATE OR REPLACE FUNCTION aureka_system.sync_orientation_participants(p_year integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE e aureka_system.education_events%rowtype; n integer;
BEGIN
 IF auth.uid() IS NULL OR NOT aureka_system.can_manage_education() OR NOT aureka_system.can_access_room_or_global(30) THEN RAISE EXCEPTION 'Akses sinkronisasi ditolak.' USING ERRCODE='42501'; END IF;
 IF p_year NOT BETWEEN 2000 AND 2100 THEN RAISE EXCEPTION 'Tahun tidak valid.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(63030,p_year);
 SELECT * INTO e FROM aureka_system.education_events WHERE event_type='orientasi_mahasiswa' AND room_id=30 AND extract(year from start_at at time zone 'Asia/Pontianak')=p_year AND status<>'cancelled' ORDER BY start_at,id LIMIT 1;
 IF NOT FOUND THEN
 INSERT INTO aureka_system.education_events(event_type,title,topic,organizer,room_id,start_at,end_at,venue,status,certificate_template)
 VALUES('orientasi_mahasiswa','Orientasi Mahasiswa '||p_year,'Orientasi mahasiswa praktik','Tim Koordinasi Pendidikan',30,make_timestamptz(p_year,1,1,0,0,0,'Asia/Pontianak'),make_timestamptz(p_year+1,1,1,0,0,0,'Asia/Pontianak')-interval '1 second','UPT RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak','published','{"title":"SERTIFIKAT ORIENTASI MAHASISWA","page":"A4-landscape"}'::jsonb) RETURNING * INTO e;
 END IF;
 INSERT INTO aureka_system.education_participants(event_id,participant_type,source_quality_record_id,participant_code,full_name,institution,profession_or_program,room_id,participant_role,activity_name,period_label,status)
 SELECT e.id,'student',q.id,q.id::text,trim(f->>'Nama Mahasiswa'),coalesce(trim(f->>'Kampus'),''),coalesce(trim(f->>'Profesi/Prodi'),trim(f->>'Profesi'),trim(f->>'Prodi'),''),30,'Peserta',e.title,coalesce(nullif(concat_ws(' s.d. ',nullif(trim(coalesce(f->>'Tanggal Mulai Praktek',f->>'Tanggal Mulai Praktik')),''),nullif(trim(coalesce(f->>'Tanggal Selesai Praktek',f->>'Tanggal Selesai Praktik')),'')),''),q.record_date::text,''),'registered'
 FROM aureka_quality.quality_records q CROSS JOIN LATERAL (SELECT coalesce(q.core_data->'form_fields',q.core_data->'form_data','{}'::jsonb) AS f) s
 WHERE q.room_id=30 AND q.profile_year=p_year AND q.measurement_grain='activity' AND q.status<>'archived' AND q.archived_at IS NULL AND nullif(trim(f->>'Nama Mahasiswa'),'') IS NOT NULL
 ON CONFLICT(event_id,source_quality_record_id) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('event_id',e.id,'inserted',n);
END $$;
REVOKE ALL ON FUNCTION aureka_system.sync_orientation_participants(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_system.sync_orientation_participants(integer) TO authenticated;

