CREATE TABLE aureka_quality.unified_import_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 module_key text NOT NULL CHECK(module_key='spm'),
 profile_year integer NOT NULL CHECK(profile_year BETWEEN 1900 AND 2200),
 file_sha256 text NOT NULL CHECK(file_sha256 ~ '^[0-9a-f]{64}$'),
 payload_sha256 text NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 expected_rows integer NOT NULL CHECK(expected_rows BETWEEN 1 AND 5000),
 inserted_rows integer NOT NULL CHECK(inserted_rows>=0),
 updated_rows integer NOT NULL CHECK(updated_rows>=0),
 unchanged_rows integer NOT NULL CHECK(unchanged_rows>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expected_rows=inserted_rows+updated_rows+unchanged_rows),
 UNIQUE(actor_id,module_key,profile_year,file_sha256,payload_sha256)
);
ALTER TABLE aureka_quality.unified_import_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON aureka_quality.unified_import_receipts FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION aureka_quality.unified_spm_import(p_year integer,p_file_sha256 text,p_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET statement_timeout TO '120s' AS $fn$
DECLARE
 v_uid uuid:=auth.uid(); v_role text:=aureka_system.current_role_code(); v_hash text;
 v_prev aureka_quality.unified_import_receipts%ROWTYPE; v_total integer; v_inserted integer; v_updated integer; v_unchanged integer; v_written integer; v_id uuid;
BEGIN
 IF v_uid IS NULL OR NOT coalesce(aureka_system.password_rotation_complete(),false) OR coalesce(v_role,'') NOT IN ('ADMIN','PMKP','PIC','MANAGEMENT','KABID','DIREKTUR') THEN RAISE EXCEPTION 'Akses impor SPM ditolak.' USING ERRCODE='42501'; END IF;
 IF p_year IS NULL OR p_year NOT BETWEEN 1900 AND 2200 OR coalesce(p_file_sha256,'') !~ '^[0-9a-f]{64}$' OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Cakupan, sidik file, atau format baris tidak valid.' USING ERRCODE='22023'; END IF;
 v_total:=jsonb_array_length(p_rows);
 IF v_total NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'Jumlah baris harus 1–5000.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE jsonb_typeof(x)<>'object' OR NOT coalesce(pg_input_is_valid(x->>'indicator_id','uuid'),false) OR coalesce(x->>'period_month','') !~ '^([1-9]|1[0-2])$' OR (x->>'room_id' IS NOT NULL AND (coalesce(x->>'room_id','') !~ '^[0-9]+$' OR NOT pg_input_is_valid(x->>'room_id','bigint'))) OR jsonb_typeof(x->'input_json') IS DISTINCT FROM 'object' OR length(coalesce(x->>'notes',''))>2000) THEN RAISE EXCEPTION 'Struktur baris SPM tidak valid; belum ada data disimpan.' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) GROUP BY indicator_id,period_month,room_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Kunci indikator, unit, dan periode ganda dalam workbook.' USING ERRCODE='23505'; END IF;
 PERFORM pg_advisory_xact_lock(175030,p_year);
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) LEFT JOIN aureka_quality.spm_indicators i ON i.id=x.indicator_id AND i.profile_year=p_year AND i.is_active WHERE i.id IS NULL OR i.source_mode NOT IN ('standalone','quality_denominator_linked') OR (x.room_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.master_rooms mr WHERE mr.id=x.room_id AND mr.is_active)) OR (v_role NOT IN ('ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR') AND (coalesce(x.room_id,i.owner_room_id) IS NULL OR NOT coalesce(aureka_system.has_quality_room_access(coalesce(x.room_id,i.owner_room_id)),false)))) THEN RAISE EXCEPTION 'Profil, sumber indikator, atau akses unit tidak sesuai.' USING ERRCODE='42501'; END IF;
 -- Values must be actual JSON numbers; reject unknown fields and negative quantities.
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) JOIN aureka_quality.spm_indicators i ON i.id=x.indicator_id WHERE EXISTS(SELECT 1 FROM jsonb_each(x.input_json) v WHERE CASE WHEN jsonb_typeof(v.value)='number' THEN (v.value#>>'{}')::numeric<0 ELSE true END) OR NOT coalesce(CASE
 WHEN i.source_mode='quality_denominator_linked' THEN x.input_json ? 'numerator' AND (x.input_json-'numerator')='{}'::jsonb AND x.room_id IS NULL
 WHEN i.calculation_config->>'method'='manual_value' THEN x.input_json ? 'value' AND (x.input_json-'value')='{}'::jsonb
 WHEN i.calculation_config->>'method'='score_to_percent' THEN x.input_json ?& ARRAY['score_mean','respondents'] AND (x.input_json-ARRAY['score_mean','respondents'])='{}'::jsonb AND (x.input_json->>'respondents')::numeric>0 AND (x.input_json->>'score_mean')::numeric<=coalesce((i.calculation_config->>'scale_max')::numeric,4)
 WHEN i.calculation_config->>'method' IN ('ratio','time_average','no_event_rate') THEN x.input_json ?& ARRAY['numerator','denominator'] AND (x.input_json-ARRAY['numerator','denominator'])='{}'::jsonb AND ((x.input_json->>'denominator')::numeric>0 OR ((x.input_json->>'denominator')::numeric=0 AND (x.input_json->>'numerator')::numeric=0)) AND (i.calculation_config->>'method'<>'no_event_rate' OR (x.input_json->>'numerator')::numeric<=(x.input_json->>'denominator')::numeric)
 ELSE false END,false)) THEN RAISE EXCEPTION 'Nilai numerik tidak sesuai metode perhitungan SPM.' USING ERRCODE='22023'; END IF;
 -- Use current source denominator, not the browser preview.
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) JOIN aureka_quality.spm_indicators i ON i.id=x.indicator_id WHERE i.source_mode='quality_denominator_linked' AND (x.input_json->>'numerator')::numeric > (SELECT count(*) FROM aureka_quality.quality_records r WHERE r.profile_year=p_year AND r.archived_at IS NULL AND r.status IN ('ready','validated') AND r.measurement_grain='patient_episode' AND extract(month from r.record_date)=x.period_month AND r.room_id IN (SELECT (j#>>'{}')::bigint FROM jsonb_array_elements(i.source_config->'source_room_ids') j))) THEN RAISE EXCEPTION 'Numerator melebihi denominator sumber terkini.' USING ERRCODE='22023'; END IF;
 SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(x) ORDER BY x.indicator_id,x.period_month,x.room_id)::text,'UTF8')),'hex') INTO v_hash FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text);
 SELECT * INTO v_prev FROM aureka_quality.unified_import_receipts WHERE actor_id=v_uid AND module_key='spm' AND profile_year=p_year AND file_sha256=p_file_sha256 AND payload_sha256=v_hash;
 IF FOUND THEN RETURN jsonb_build_object('batch_id',v_prev.id,'written',v_prev.expected_rows,'inserted',v_prev.inserted_rows,'updated',v_prev.updated_rows,'unchanged',v_prev.unchanged_rows,'replayed',true); END IF;
 PERFORM m.id FROM aureka_quality.spm_monthly_measurements m JOIN jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) ON m.indicator_id=x.indicator_id AND m.profile_year=p_year AND m.period_month=x.period_month AND m.room_id IS NOT DISTINCT FROM x.room_id ORDER BY m.id FOR UPDATE OF m;
 IF EXISTS(SELECT 1 FROM aureka_quality.spm_monthly_measurements m JOIN jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) ON m.indicator_id=x.indicator_id AND m.profile_year=p_year AND m.period_month=x.period_month AND m.room_id IS NOT DISTINCT FROM x.room_id WHERE m.status='validated' AND m.input_json IS DISTINCT FROM x.input_json) THEN RAISE EXCEPTION 'Impor ditolak: perubahan menimpa SPM yang telah divalidasi. Gunakan revisi resmi.' USING ERRCODE='55000'; END IF;
 SELECT count(*) FILTER(WHERE m.id IS NULL),count(*) FILTER(WHERE m.id IS NOT NULL AND m.input_json IS DISTINCT FROM x.input_json),count(*) FILTER(WHERE m.id IS NOT NULL AND m.input_json=x.input_json) INTO v_inserted,v_updated,v_unchanged FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text) LEFT JOIN aureka_quality.spm_monthly_measurements m ON m.indicator_id=x.indicator_id AND m.profile_year=p_year AND m.period_month=x.period_month AND m.room_id IS NOT DISTINCT FROM x.room_id;
 INSERT INTO aureka_quality.spm_monthly_measurements(indicator_id,profile_year,period_month,room_id,input_json,status,notes,entered_by,updated_by)
 SELECT x.indicator_id,p_year,x.period_month,x.room_id,x.input_json,'submitted',x.notes,v_uid,v_uid FROM jsonb_to_recordset(p_rows) x(indicator_id uuid,period_month smallint,room_id bigint,input_json jsonb,notes text)
 ON CONFLICT(indicator_id,profile_year,period_month,room_id) DO UPDATE SET input_json=excluded.input_json,status='submitted',notes=excluded.notes,updated_by=v_uid,updated_at=now() WHERE spm_monthly_measurements.status<>'validated' AND spm_monthly_measurements.input_json IS DISTINCT FROM excluded.input_json;
 GET DIAGNOSTICS v_written=ROW_COUNT;
 IF v_written<>v_inserted+v_updated THEN RAISE EXCEPTION 'Data berubah selama impor. Semua perubahan dibatalkan; muat ulang.' USING ERRCODE='40001'; END IF;
 INSERT INTO aureka_quality.unified_import_receipts(actor_id,module_key,profile_year,file_sha256,payload_sha256,expected_rows,inserted_rows,updated_rows,unchanged_rows) VALUES(v_uid,'spm',p_year,p_file_sha256,v_hash,v_total,v_inserted,v_updated,v_unchanged) RETURNING id INTO v_id;
 RETURN jsonb_build_object('batch_id',v_id,'written',v_total,'inserted',v_inserted,'updated',v_updated,'unchanged',v_unchanged,'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION aureka_quality.unified_spm_import(integer,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_quality.unified_spm_import(integer,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION aureka_quality.unified_import_history() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid:=auth.uid(); v_role text:=aureka_system.current_role_code(); v_result jsonb;
BEGIN
 IF v_uid IS NULL OR NOT coalesce(aureka_system.password_rotation_complete(),false) OR coalesce(v_role,'') NOT IN ('ADMIN','PMKP','PIC','MANAGEMENT','KABID','DIREKTUR') THEN RAISE EXCEPTION 'Akses riwayat impor ditolak.' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC),'[]'::jsonb) INTO v_result FROM (
 SELECT id,'mutu'::text module_key,profile_year,room_id,status,expected_rows,created_at,committed_at FROM aureka_quality.quality_import_batches WHERE created_by=v_uid AND aureka_system.has_quality_room_access(room_id)
 UNION ALL SELECT id,module_key,profile_year,NULL::bigint,'committed',expected_rows,created_at,created_at FROM aureka_quality.unified_import_receipts WHERE actor_id=v_uid
 ORDER BY created_at DESC LIMIT 100
 ) t;
 RETURN v_result;
END $fn$;
REVOKE ALL ON FUNCTION aureka_quality.unified_import_history() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_quality.unified_import_history() TO authenticated;
NOTIFY pgrst,'reload schema';
