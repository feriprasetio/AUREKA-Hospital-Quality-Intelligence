SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
-- Restricted derived fields used by existing aggregate RPCs; no grants to API roles.
ALTER TABLE aureka_private.episode_diagnosis_read_projection
 ADD COLUMN mrn_normalized text,
 ADD COLUMN is_inpatient boolean,
 ADD COLUMN discharge_present boolean,
 ADD COLUMN los_days numeric;
CREATE FUNCTION aureka_private.project_episode_metrics(p_core jsonb)
RETURNS TABLE(mrn_normalized text,is_inpatient boolean,discharge_present boolean,los_days numeric)
LANGUAGE sql STABLE SET search_path=''
AS $function$
WITH parsed AS (
 SELECT
 aureka_quality.normalize_no_rm(coalesce(nullif(trim(c.medical_record_no),''),nullif(trim(f."No. Rekam Medis"),''),nullif(trim(f."No. RM"),''))) AS mrn_normalized,
 coalesce(nullif(trim(c.admission_at),''),nullif(trim(f."Tanggal Masuk"),''),nullif(trim(f."Waktu Masuk"),''),nullif(trim(f."Tanggal Dilayani"),'')) AS admission_raw,
 coalesce(nullif(trim(c.discharge_at),''),nullif(trim(f."Tanggal Keluar"),'')) AS discharge_raw,
 coalesce(nullif(trim(c.los_days),''),nullif(trim(cf."Length of Stay"),''),nullif(trim(cf."Lenght of Stay"),''),nullif(trim(f."Length of Stay"),''),nullif(trim(f."Lenght of Stay"),'')) AS los_raw,
 (p_core ? 'discharge_at' OR form.source_form ? 'Tanggal Keluar') AS is_inpatient
 FROM pg_catalog.jsonb_to_record(CASE WHEN pg_catalog.jsonb_typeof(p_core)='object' THEN p_core ELSE '{}'::jsonb END) c(medical_record_no text,admission_at text,discharge_at text,los_days text,calculated_fields jsonb)
 CROSS JOIN LATERAL (SELECT coalesce(p_core->'form_fields',p_core->'form_data','{}'::jsonb) source_form) form
 CROSS JOIN LATERAL pg_catalog.jsonb_to_record(CASE WHEN pg_catalog.jsonb_typeof(form.source_form)='object' THEN form.source_form ELSE '{}'::jsonb END)
 f("No. Rekam Medis" text,"No. RM" text,"Tanggal Masuk" text,"Waktu Masuk" text,"Tanggal Dilayani" text,"Tanggal Keluar" text,"Length of Stay" text,"Lenght of Stay" text)
 CROSS JOIN LATERAL pg_catalog.jsonb_to_record(CASE WHEN pg_catalog.jsonb_typeof(c.calculated_fields)='object' THEN c.calculated_fields ELSE '{}'::jsonb END)
 cf("Length of Stay" text,"Lenght of Stay" text)
)
SELECT mrn_normalized,is_inpatient,discharge_raw IS NOT NULL,
 CASE
 WHEN is_inpatient AND nullif(trim(discharge_raw),'') IS NOT NULL AND trim(los_raw) ~ '^[0-9]+(\.[0-9]+)?$'
 THEN CASE WHEN pg_catalog.pg_input_is_valid(trim(los_raw),'numeric') THEN trim(los_raw)::numeric ELSE NULL::numeric END
 WHEN is_inpatient AND admission_raw ~ '^\d{4}-\d{2}-\d{2}' AND discharge_raw ~ '^\d{4}-\d{2}-\d{2}'
 AND pg_catalog.pg_input_is_valid(left(replace(admission_raw,'T',' '),19),'timestamp without time zone')
 AND pg_catalog.pg_input_is_valid(left(replace(discharge_raw,'T',' '),19),'timestamp without time zone')
 AND left(replace(discharge_raw,'T',' '),19)>=left(replace(admission_raw,'T',' '),19)
 THEN greatest(1,ceil(extract(epoch FROM (left(replace(discharge_raw,'T',' '),19)::timestamp-left(replace(admission_raw,'T',' '),19)::timestamp))/86400.0))::numeric
 ELSE NULL::numeric END
 FROM parsed;
$function$;
REVOKE ALL ON FUNCTION aureka_private.project_episode_metrics(jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION aureka_private.sync_episode_diagnosis_read_projection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
 IF NEW.measurement_grain='patient_episode' AND NEW.archived_at IS NULL AND NEW.status<>'archived' THEN
  IF TG_OP='UPDATE' THEN
   IF OLD.core_data IS NOT DISTINCT FROM NEW.core_data AND OLD.subject_json IS NOT DISTINCT FROM NEW.subject_json
   AND OLD.measurement_grain=NEW.measurement_grain AND OLD.archived_at IS NOT DISTINCT FROM NEW.archived_at AND OLD.status<>'archived'
   AND EXISTS(SELECT 1 FROM aureka_private.episode_diagnosis_read_projection p WHERE p.record_id=NEW.id AND p.discharge_present IS NOT NULL)
   THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO aureka_private.episode_diagnosis_read_projection(record_id,dob,diagnosis_documents,mrn_normalized,is_inpatient,discharge_present,los_days)
  SELECT NEW.id,p.dob,p.diagnosis_documents,m.mrn_normalized,m.is_inpatient,m.discharge_present,m.los_days
  FROM aureka_private.project_episode_diagnosis(NEW.core_data,NEW.subject_json) p
  CROSS JOIN aureka_private.project_episode_metrics(NEW.core_data) m
  ON CONFLICT(record_id) DO UPDATE SET dob=excluded.dob,diagnosis_documents=excluded.diagnosis_documents,
  mrn_normalized=excluded.mrn_normalized,is_inpatient=excluded.is_inpatient,discharge_present=excluded.discharge_present,los_days=excluded.los_days;
 ELSE
  DELETE FROM aureka_private.episode_diagnosis_read_projection WHERE record_id=NEW.id;
 END IF;
 RETURN NEW;
END;
$function$;
UPDATE aureka_private.episode_diagnosis_read_projection p
SET mrn_normalized=m.mrn_normalized,is_inpatient=m.is_inpatient,discharge_present=m.discharge_present,los_days=m.los_days
FROM aureka_quality.quality_records q CROSS JOIN LATERAL aureka_private.project_episode_metrics(q.core_data) m
WHERE q.id=p.record_id;
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM aureka_private.episode_diagnosis_read_projection WHERE discharge_present IS NULL)
 THEN RAISE EXCEPTION 'Incomplete episode metrics projection'; END IF;
 IF has_table_privilege('anon','aureka_private.episode_diagnosis_read_projection','SELECT') OR has_table_privilege('authenticated','aureka_private.episode_diagnosis_read_projection','SELECT')
 THEN RAISE EXCEPTION 'Episode projection grant regression'; END IF;
END $verify$;
ANALYZE aureka_private.episode_diagnosis_read_projection;
