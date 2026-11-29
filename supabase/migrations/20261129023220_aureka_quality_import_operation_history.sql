-- Owner-scoped metadata only; the staging tables remain private.
CREATE FUNCTION aureka_quality.quality_import_operation_history(p_room_id bigint,p_year integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_user uuid:=auth.uid(); v_role text:=aureka_system.current_role_code();
BEGIN
 IF v_user IS NULL OR coalesce(v_role,'') NOT IN ('ADMIN','PMKP','PIC')
 OR p_room_id IS NULL OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100
 OR NOT coalesce(aureka_system.has_quality_room_access(p_room_id),false) THEN
  RAISE EXCEPTION 'Akses riwayat impor tidak diberikan.' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object('room_id',p_room_id,'year',p_year,'rows',
 coalesce((
 SELECT jsonb_agg(jsonb_build_object('id',b.id,'status',b.status,'expected_rows',b.expected_rows,
 'staged_rows',CASE WHEN b.status IN ('validated','committed') THEN b.expected_rows
  WHEN jsonb_typeof(b.summary_json->'staged_rows')='number'
   AND (b.summary_json->>'staged_rows') ~ '^[0-9]{1,5}$'
   THEN least(b.expected_rows,(b.summary_json->>'staged_rows')::integer)
  WHEN b.expected_rows=0 THEN 0 ELSE NULL END,
 'created_at',b.created_at,'updated_at',b.updated_at,'committed_at',b.committed_at)
 ORDER BY b.created_at DESC,b.id DESC)
 FROM (SELECT id,status,expected_rows,summary_json,created_at,updated_at,committed_at
  FROM aureka_quality.quality_import_batches
  WHERE created_by=v_user AND room_id=p_room_id AND profile_year=p_year
  AND (import_mode='data_only' OR v_role='ADMIN')
  ORDER BY created_at DESC,id DESC LIMIT 50) b
 ),'[]'::jsonb));
END;
$function$;
REVOKE ALL ON FUNCTION aureka_quality.quality_import_operation_history(bigint,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION aureka_quality.quality_import_operation_history(bigint,integer) TO authenticated;
COMMENT ON FUNCTION aureka_quality.quality_import_operation_history(bigint,integer) IS 'Read-only owner and current unit scoped import status; excludes source filenames, payloads, profile content and raw error details.';
