-- Delete a reviewed pending response, not the patient record and not a clinical exclusion.
ALTER TABLE aureka_quality.quality_reconciliation_audit
  DROP CONSTRAINT quality_reconciliation_audit_action_type_check;
ALTER TABLE aureka_quality.quality_reconciliation_audit
  ADD CONSTRAINT quality_reconciliation_audit_action_type_check CHECK (
    action_type IN ('response_auto_mapped','response_manually_mapped',
      'warning_accepted_derived_value','warning_marked_source_correction',
      'warning_accepted_existing_data','response_deleted'));

CREATE OR REPLACE FUNCTION aureka_quality.quality_reconciliation_delete_bulk(
  p_room_id bigint, p_profile_year integer, p_indicator_id uuid,
  p_source_label text, p_source_code text, p_mapping_status text,
  p_expected_count integer, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET statement_timeout TO '120s'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason,''));
  v_code text;
  v_ids uuid[];
  v_item record;
  v_count integer;
  v_changed integer;
BEGIN
  IF v_uid IS NULL OR coalesce(aureka_system.current_role_code(),'') NOT IN ('ADMIN','PMKP')
     OR NOT coalesce(aureka_system.password_rotation_complete(),false)
     OR NOT coalesce(aureka_system.has_quality_room_access(p_room_id),false) THEN
    RAISE EXCEPTION 'Akses penghapusan isian ditolak.' USING ERRCODE='42501';
  END IF;
  IF p_room_id IS NULL OR p_profile_year IS NULL OR p_profile_year NOT BETWEEN 2000 AND 2100
     OR p_indicator_id IS NULL OR p_source_label IS NULL OR p_mapping_status IS NULL
     OR p_expected_count IS NULL OR p_expected_count < 1 OR length(v_reason) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'Cakupan, jumlah atau alasan penghapusan tidak valid.' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(175029,p_profile_year);
  SELECT ip.code INTO v_code FROM aureka_quality.indicator_profiles ip
    WHERE ip.id=p_indicator_id AND ip.room_id=p_room_id AND ip.profile_year=p_profile_year FOR SHARE;
  IF NOT FOUND OR v_code IS NULL THEN
    RAISE EXCEPTION 'Profil indikator tidak ditemukan.' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.master_rooms WHERE id=p_room_id AND is_active) THEN
    RAISE EXCEPTION 'Unit tidak aktif.' USING ERRCODE='22023';
  END IF;
  -- Match the entire displayed group, including mapping status; lock both representations.
  SELECT array_agg(c.id ORDER BY c.id) INTO v_ids FROM (
    SELECT rr.id FROM aureka_quality.quality_record_responses rr
    JOIN aureka_quality.quality_records qr ON qr.id=rr.record_id
    WHERE qr.room_id=p_room_id AND qr.profile_year=p_profile_year AND qr.status<>'archived'
      AND rr.indicator_id=p_indicator_id AND rr.review_status='pending'
      AND coalesce(nullif(btrim(rr.raw_value->>'source_value'),''),rr.response_label,'')=p_source_label
      AND nullif(btrim(rr.raw_value->>'source_code'),'') IS NOT DISTINCT FROM nullif(btrim(p_source_code),'')
      AND coalesce(nullif(rr.raw_value->>'mapping_status',''),'unknown')=p_mapping_status
    ORDER BY qr.id,rr.id FOR UPDATE OF qr,rr
  ) c;
  IF coalesce(cardinality(v_ids),0)<>p_expected_count THEN
    RAISE EXCEPTION 'Jumlah respons berubah. Muat ulang antrean sebelum menghapus.' USING ERRCODE='22023';
  END IF;
  -- Do not silently delete from a locked record or remove a key shared by another response.
  IF EXISTS (
    SELECT 1 FROM aureka_quality.quality_record_responses rr
    JOIN aureka_quality.quality_records qr ON qr.id=rr.record_id
    WHERE rr.id=ANY(v_ids) AND (
      qr.status NOT IN ('draft','ready','reopened') OR qr.archived_at IS NOT NULL
      OR NOT coalesce(qr.core_data->'indicator_values' ? v_code,false)
      OR EXISTS (
        SELECT 1 FROM aureka_quality.quality_record_responses x
        JOIN aureka_quality.indicator_profiles ip ON ip.id=x.indicator_id
        WHERE x.record_id=rr.record_id AND ip.code=v_code AND x.id<>rr.id
      )
    )
  ) THEN
    RAISE EXCEPTION 'Ada logbook terkunci atau isian tidak konsisten. Penghapusan dibatalkan.' USING ERRCODE='22023';
  END IF;
  v_count:=0;
  FOR v_item IN
    SELECT rr.id response_id,rr.record_id,rr.response_label,rr.response_code,rr.raw_value,
           qr.core_data->'indicator_values'->v_code embedded
    FROM aureka_quality.quality_record_responses rr JOIN aureka_quality.quality_records qr ON qr.id=rr.record_id
    WHERE rr.id=ANY(v_ids) ORDER BY rr.record_id,rr.id
  LOOP
    UPDATE aureka_quality.quality_records qr
    SET core_data=jsonb_set(qr.core_data,'{indicator_values}',(qr.core_data->'indicator_values')-v_code,false)
    WHERE qr.id=v_item.record_id;
    GET DIAGNOSTICS v_changed=ROW_COUNT;
    IF v_changed<>1 THEN RAISE EXCEPTION 'Gagal mengosongkan isian logbook.'; END IF;
    DELETE FROM aureka_quality.quality_record_responses rr
    WHERE rr.id=v_item.response_id AND rr.review_status='pending';
    GET DIAGNOSTICS v_changed=ROW_COUNT;
    IF v_changed<>1 THEN RAISE EXCEPTION 'Gagal menghapus respons pending.'; END IF;
    -- The deleted response UUID is retained as evidence instead of a dangling foreign key.
    INSERT INTO aureka_quality.quality_reconciliation_audit(
      room_id,profile_year,indicator_id,record_id,response_id,action_type,
      source_label,source_code,target_label,target_code,decision_note,before_json,after_json,actor_id
    ) VALUES (
      p_room_id,p_profile_year,p_indicator_id,v_item.record_id,NULL,'response_deleted',
      p_source_label,p_source_code,NULL,NULL,v_reason,
      jsonb_build_object('response_id',v_item.response_id,'response_label',v_item.response_label,
        'response_code',v_item.response_code,'raw_value',v_item.raw_value,'embedded',v_item.embedded,'review_status','pending'),
      jsonb_build_object('indicator_code',v_code,'response_deleted',true,'logbook_retained',true),v_uid
    );
    v_count:=v_count+1;
  END LOOP;
  IF v_count<>p_expected_count THEN RAISE EXCEPTION 'Jumlah penghapusan tidak sesuai.'; END IF;
  RETURN jsonb_build_object('success',true,'affected_count',v_count,'indicator_code',v_code);
END
$function$;
REVOKE ALL ON FUNCTION aureka_quality.quality_reconciliation_delete_bulk(bigint,integer,uuid,text,text,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION aureka_quality.quality_reconciliation_delete_bulk(bigint,integer,uuid,text,text,text,integer,text) TO authenticated;
NOTIFY pgrst,'reload schema';
