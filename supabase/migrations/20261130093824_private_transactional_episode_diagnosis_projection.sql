SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
CREATE TABLE aureka_private.episode_diagnosis_read_projection (
 record_id uuid PRIMARY KEY REFERENCES aureka_quality.quality_records(id) ON DELETE CASCADE,
 dob date,
 diagnosis_documents text[] NOT NULL
);
ALTER TABLE aureka_private.episode_diagnosis_read_projection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE aureka_private.episode_diagnosis_read_projection FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION aureka_private.project_episode_diagnosis(p_core jsonb,p_subject jsonb)
RETURNS TABLE(dob date,diagnosis_documents text[]) LANGUAGE sql IMMUTABLE SET search_path=''
AS $function$
 SELECT aureka_quality.history_iso_day(coalesce(nullif(btrim(ff."Tanggal Lahir"),''),nullif(btrim(fd."Tanggal Lahir"),''))),
 ARRAY[c.diagnosis,sj.diagnosis,ff."Diagnosa Tegak",fd."Diagnosa Tegak",ff."Diagnosa IGD",fd."Diagnosa IGD",ff."Diagnosa Primer",fd."Diagnosa Primer",ff."Diagnosa Utama",fd."Diagnosa Utama",ff."Diagnosa",fd."Diagnosa",ff."Diagnosa Operasi",fd."Diagnosa Operasi",ff."Diagnosa Sekunder",fd."Diagnosa Sekunder",ff."Diagnosis Sekunder",fd."Diagnosis Sekunder",ff."Diagnosa Pasien",fd."Diagnosa Pasien",ff."Diagnosis Medis",fd."Diagnosis Medis"]
 FROM jsonb_to_record(case when jsonb_typeof(p_core)='object' then p_core else '{}'::jsonb end) c(diagnosis text,form_fields jsonb,form_data jsonb)
 CROSS JOIN LATERAL jsonb_to_record(case when jsonb_typeof(p_subject)='object' then p_subject else '{}'::jsonb end) sj(diagnosis text)
 CROSS JOIN LATERAL jsonb_to_record(case when jsonb_typeof(c.form_fields)='object' then c.form_fields else '{}'::jsonb end) ff("Tanggal Lahir" text,"Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
 CROSS JOIN LATERAL jsonb_to_record(case when jsonb_typeof(c.form_data)='object' then c.form_data else '{}'::jsonb end) fd("Tanggal Lahir" text,"Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text);
$function$;
REVOKE ALL ON FUNCTION aureka_private.project_episode_diagnosis(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION aureka_private.sync_episode_diagnosis_read_projection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
 IF NEW.measurement_grain='patient_episode' AND NEW.archived_at IS NULL AND NEW.status<>'archived' THEN
  IF TG_OP='UPDATE' THEN
   IF OLD.core_data IS NOT DISTINCT FROM NEW.core_data AND OLD.subject_json IS NOT DISTINCT FROM NEW.subject_json
    AND OLD.measurement_grain=NEW.measurement_grain AND OLD.archived_at IS NOT DISTINCT FROM NEW.archived_at
    AND OLD.status<>'archived'
    AND EXISTS(SELECT 1 FROM aureka_private.episode_diagnosis_read_projection p WHERE p.record_id=NEW.id)
   THEN RETURN NEW; END IF;
  END IF;
  INSERT INTO aureka_private.episode_diagnosis_read_projection(record_id,dob,diagnosis_documents)
  SELECT NEW.id,p.dob,p.diagnosis_documents FROM aureka_private.project_episode_diagnosis(NEW.core_data,NEW.subject_json) p
  ON CONFLICT(record_id) DO UPDATE SET dob=excluded.dob,diagnosis_documents=excluded.diagnosis_documents;
 ELSE
  DELETE FROM aureka_private.episode_diagnosis_read_projection WHERE record_id=NEW.id;
 END IF;
 RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION aureka_private.sync_episode_diagnosis_read_projection() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_episode_diagnosis_read_projection AFTER INSERT OR UPDATE OF core_data,subject_json,measurement_grain,archived_at,status
ON aureka_quality.quality_records FOR EACH ROW EXECUTE FUNCTION aureka_private.sync_episode_diagnosis_read_projection();
INSERT INTO aureka_private.episode_diagnosis_read_projection(record_id,dob,diagnosis_documents)
SELECT q.id,p.dob,p.diagnosis_documents FROM aureka_quality.quality_records q
CROSS JOIN LATERAL aureka_private.project_episode_diagnosis(q.core_data,q.subject_json) p
WHERE q.measurement_grain='patient_episode' AND q.archived_at IS NULL AND q.status<>'archived';
ANALYZE aureka_private.episode_diagnosis_read_projection;
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM aureka_quality.quality_records q LEFT JOIN aureka_private.episode_diagnosis_read_projection p ON p.record_id=q.id
 WHERE q.measurement_grain='patient_episode' AND q.archived_at IS NULL AND q.status<>'archived' AND p.record_id IS NULL)
 THEN RAISE EXCEPTION 'Episode projection coverage failure'; END IF;
 IF EXISTS(SELECT 1 FROM aureka_private.episode_diagnosis_read_projection p JOIN aureka_quality.quality_records q ON q.id=p.record_id WHERE q.measurement_grain<>'patient_episode' OR q.archived_at IS NOT NULL OR q.status='archived')
 THEN RAISE EXCEPTION 'Episode projection retained inactive record'; END IF;
 IF has_table_privilege('anon','aureka_private.episode_diagnosis_read_projection','SELECT') OR has_table_privilege('authenticated','aureka_private.episode_diagnosis_read_projection','SELECT')
 THEN RAISE EXCEPTION 'Episode projection grant regression'; END IF;
END $verify$;
