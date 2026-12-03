CREATE OR REPLACE FUNCTION aureka_quality.quality_reconciliation_classify_source_bulk(
 p_room_id bigint,p_profile_year integer,p_indicator_id uuid,p_source_label text,p_source_code text,
 p_mapping_status text,p_choice text,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET statement_timeout TO '120s' AS $fn$
DECLARE
 v_uid uuid:=auth.uid(); v_role text:=aureka_system.current_role_code();
 v_profile aureka_quality.indicator_profiles%ROWTYPE;
 v_reason text:=btrim(coalesce(p_reason,'')); v_code smallint; v_exclude boolean;
 v_n boolean; v_n_count integer; v_config jsonb; v_now timestamptz:=clock_timestamp(); v_count bigint;
 v_label text:=coalesce(p_source_label,''); v_action text;
BEGIN
 IF v_uid IS NULL OR coalesce(v_role,'') NOT IN ('ADMIN','PMKP')
 OR NOT coalesce(aureka_system.password_rotation_complete(),false)
 OR NOT coalesce(aureka_system.has_quality_room_access(p_room_id),false) THEN
  RAISE EXCEPTION 'Akses klasifikasi sumber ditolak.' USING ERRCODE='42501';
 END IF;
 IF p_profile_year IS NULL OR p_profile_year NOT BETWEEN 2000 AND 2100
 OR p_choice IS NULL OR p_choice NOT IN ('1','2','3','exclude')
 OR length(v_reason) NOT BETWEEN 10 AND 2000 OR p_mapping_status IS NULL THEN
  RAISE EXCEPTION 'Pilihan kode/eksklusi, cakupan, atau alasan tidak valid.' USING ERRCODE='22023';
 END IF;
 v_exclude:=p_choice='exclude';
 IF NOT v_exclude AND nullif(btrim(v_label),'') IS NULL THEN
  RAISE EXCEPTION 'Teks sumber kosong hanya dapat dipilih sebagai eksklusi.' USING ERRCODE='22023';
 END IF;
 SELECT * INTO v_profile FROM aureka_quality.indicator_profiles
 WHERE id=p_indicator_id AND room_id=p_room_id AND profile_year=p_profile_year AND is_active AND status='published' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Master indikator aktif tidak ditemukan.' USING ERRCODE='22023'; END IF;
 IF v_exclude THEN v_code:=NULL; v_n:=false; v_action:='source_text_exclusion';
 ELSE
  v_code:=p_choice::smallint; v_action:='source_text_code';
  v_config:=v_profile.schema_json->'numerator_codes';
  IF v_profile.schema_json->>'numerator_from_option'='true' OR coalesce(v_profile.schema_json->>'indicator_direction','') NOT IN ('positive','negative') THEN
   SELECT count(DISTINCT o->>'numerator'),bool_or((o->>'numerator')::boolean) INTO v_n_count,v_n
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_profile.options_json)='array' THEN v_profile.options_json ELSE '[]'::jsonb END) o
   WHERE o->>'code'=v_code::text AND coalesce(o->>'eligible','true')<>'false'
     AND coalesce(o->>'denominator_excluded','false')<>'true'
     AND coalesce(o->>'denominator','true')<>'false' AND jsonb_typeof(o->'numerator')='boolean';
   IF v_n_count<>1 THEN RAISE EXCEPTION 'Kode ini belum memiliki aturan numerator yang unik; pilih opsi master spesifik atau eksklusi jika memang tidak memenuhi denominator.' USING ERRCODE='22023'; END IF;
  ELSIF jsonb_typeof(v_config)='array' AND jsonb_array_length(v_config)>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_config) x WHERE x NOT IN ('1'::jsonb,'2'::jsonb,'3'::jsonb)) THEN
   v_n:=v_config @> jsonb_build_array(v_code);
  ELSE
   v_n:=CASE WHEN v_profile.schema_json->>'indicator_direction'='negative' THEN v_code=3 ELSE v_code=1 END;
  END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(175029,p_profile_year);
 WITH candidates AS MATERIALIZED (
   SELECT rr.id response_id,rr.record_id,rr.raw_value,rr.response_label,rr.response_code,rr.review_status,
          qr.core_data->'indicator_values'->v_profile.code embedded
   FROM aureka_quality.quality_record_responses rr JOIN aureka_quality.quality_records qr ON qr.id=rr.record_id
   WHERE qr.room_id=p_room_id AND qr.profile_year=p_profile_year AND qr.archived_at IS NULL
     AND qr.status IN ('draft','ready','reopened') AND rr.indicator_id=p_indicator_id AND rr.review_status='pending'
     AND coalesce(nullif(btrim(rr.raw_value->>'source_value'),''),rr.response_label,'')=v_label
     AND nullif(btrim(rr.raw_value->>'source_code'),'') IS NOT DISTINCT FROM nullif(btrim(p_source_code),'')
     AND coalesce(nullif(rr.raw_value->>'mapping_status',''),'unknown')=p_mapping_status
   ORDER BY rr.record_id,rr.id FOR UPDATE OF qr,rr
 ), prepared AS MATERIALIZED (
   SELECT c.*, (CASE WHEN jsonb_typeof(c.embedded)='object' THEN c.embedded ELSE '{}'::jsonb END
     ||CASE WHEN jsonb_typeof(c.raw_value)='object' THEN c.raw_value ELSE '{}'::jsonb END)
     ||jsonb_build_object('answer',v_label,'code',v_code,'source_value',coalesce(c.raw_value->>'source_value',c.response_label,v_label),
       'original_source_code',coalesce(c.raw_value->>'original_source_code',c.raw_value->>'source_code'),
       'eligible',NOT v_exclude,'denominator_excluded',v_exclude,'numerator',v_n,'denominator',NOT v_exclude,
       'review_status','classified','review_required',false,'master_review_required',false,
       'mapping_status','mapped','resolution_action',v_action,'classification_note',v_reason,'classified_by',v_uid,'classified_at',v_now) normalized
   FROM candidates c
 ), changed AS (
   UPDATE aureka_quality.quality_record_responses rr SET response_label=nullif(v_label,''),response_code=v_code,classified_code=v_code,
      raw_value=p.normalized,review_status='classified',classification_note=v_reason,classified_by=v_uid,classified_at=v_now,updated_at=v_now
   FROM prepared p WHERE rr.id=p.response_id RETURNING rr.id
 ), records AS (
   UPDATE aureka_quality.quality_records qr SET core_data=jsonb_set(coalesce(qr.core_data,'{}'::jsonb),'{indicator_values}',
      coalesce(qr.core_data->'indicator_values','{}'::jsonb)||jsonb_build_object(v_profile.code,p.normalized),true),updated_at=v_now
   FROM prepared p JOIN changed c ON c.id=p.response_id WHERE qr.id=p.record_id RETURNING qr.id
 ), audited AS (
   INSERT INTO aureka_quality.quality_reconciliation_audit(room_id,profile_year,indicator_id,record_id,response_id,
     action_type,source_label,source_code,target_label,target_code,decision_note,before_json,after_json,actor_id,created_at)
   SELECT p_room_id,p_profile_year,p_indicator_id,p.record_id,p.response_id,'response_manually_mapped',
     v_label,p_source_code,nullif(v_label,''),v_code,v_reason,
     jsonb_build_object('response_label',p.response_label,'response_code',p.response_code,'review_status',p.review_status,'raw_value',p.raw_value),
     p.normalized,v_uid,v_now FROM prepared p JOIN changed c ON c.id=p.response_id JOIN records r ON r.id=p.record_id RETURNING id
 )
 SELECT count(*) INTO v_count FROM audited;
 IF v_count=0 THEN RAISE EXCEPTION 'Tidak ada respons pending yang cocok. Muat ulang antrean.' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('success',true,'affected_count',v_count,'indicator_code',v_profile.code,'target_label',v_label,'target_code',v_code,'exclusion',v_exclude,'numerator',v_n,'denominator',NOT v_exclude);
END
$fn$;
REVOKE ALL ON FUNCTION aureka_quality.quality_reconciliation_classify_source_bulk(bigint,integer,uuid,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_quality.quality_reconciliation_classify_source_bulk(bigint,integer,uuid,text,text,text,text,text) TO authenticated;

-- Protect approved source classifications from being forged by a PIC through direct logbook writes.
CREATE OR REPLACE FUNCTION aureka_quality.guard_source_reconciliation_decision() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE v_new jsonb; v_old jsonb; v_item record;
BEGIN
 IF auth.uid() IS NULL OR (coalesce(aureka_system.current_role_code(),'') IN ('ADMIN','PMKP') AND coalesce(aureka_system.password_rotation_complete(),false)) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='quality_record_responses' THEN
  v_new:=NEW.raw_value;
  IF TG_OP='UPDATE' THEN v_old:=OLD.raw_value; END IF;
  IF v_new->>'resolution_action' IN ('source_text_code','source_text_exclusion')
   AND (v_new IS DISTINCT FROM v_old OR TG_OP='INSERT') THEN
    RAISE EXCEPTION 'Klasifikasi sumber hanya dapat disahkan Admin/PMKP.' USING ERRCODE='42501';
  END IF;
 ELSE
  v_new:=NEW.core_data->'indicator_values';
  IF TG_OP='UPDATE' THEN v_old:=OLD.core_data->'indicator_values'; END IF;
  FOR v_item IN SELECT key,value FROM jsonb_each(CASE WHEN jsonb_typeof(v_new)='object' THEN v_new ELSE '{}'::jsonb END)
   WHERE value->>'resolution_action' IN ('source_text_code','source_text_exclusion')
  LOOP
   IF v_item.value IS DISTINCT FROM v_old->v_item.key THEN
    RAISE EXCEPTION 'Klasifikasi sumber hanya dapat disahkan Admin/PMKP.' USING ERRCODE='42501';
   END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION aureka_quality.guard_source_reconciliation_decision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_source_reconciliation_response BEFORE INSERT OR UPDATE OF raw_value ON aureka_quality.quality_record_responses FOR EACH ROW EXECUTE FUNCTION aureka_quality.guard_source_reconciliation_decision();
CREATE TRIGGER guard_source_reconciliation_record BEFORE INSERT OR UPDATE OF core_data ON aureka_quality.quality_records FOR EACH ROW EXECUTE FUNCTION aureka_quality.guard_source_reconciliation_decision();
NOTIFY pgrst, 'reload schema';
