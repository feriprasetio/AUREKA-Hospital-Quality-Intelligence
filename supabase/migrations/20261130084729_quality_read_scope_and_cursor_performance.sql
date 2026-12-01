SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';
-- Preserve the existing security-definer identity, grants and scope.
CREATE OR REPLACE FUNCTION aureka_system.quality_read_room_ids()
RETURNS bigint[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 WITH caller AS MATERIALIZED (
   SELECT p.user_id,p.primary_room_id,r.code
   FROM aureka_system.user_profiles p
   JOIN aureka_system.app_roles r ON r.id=p.role_id
   WHERE p.user_id=(SELECT auth.uid()) AND p.is_active=true
     AND p.deactivated_at IS NULL AND NOT coalesce(p.must_change_password,false)
     AND r.is_active=true AND r.code IS NOT NULL
 )
 SELECT coalesce(pg_catalog.array_agg(m.id), '{}'::bigint[])
 FROM public.master_rooms m CROSS JOIN caller c
 WHERE c.code IN ('ADMIN','PMKP') OR c.primary_room_id=m.id
 OR EXISTS(SELECT 1 FROM aureka_system.user_room_assignments a
   WHERE a.user_id=c.user_id AND a.room_id=m.id AND a.is_active=true);
$function$;
-- Verify exact room-set equivalence against the unchanged authorization predicate.
DO $verify$
DECLARE uid uuid; old_rooms bigint[]; new_rooms bigint[]; previous_sub text;
BEGIN
 previous_sub:=current_setting('request.jwt.claim.sub',true);
 FOR uid IN SELECT user_id FROM aureka_system.user_profiles UNION ALL SELECT '00000000-0000-0000-0000-000000000000'::uuid LOOP
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  SELECT coalesce(array_agg(id ORDER BY id),'{}'::bigint[]) INTO old_rooms FROM public.master_rooms WHERE aureka_system.has_quality_room_access(id);
  SELECT coalesce(array_agg(x ORDER BY x),'{}'::bigint[]) INTO new_rooms FROM unnest(aureka_system.quality_read_room_ids()) x;
  IF old_rooms IS DISTINCT FROM new_rooms THEN RAISE EXCEPTION 'Room authorization regression'; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',coalesce(previous_sub,''),true);
END $verify$;
-- Cover hospital-wide chronological episode reads and active-record cursor scans.
CREATE INDEX IF NOT EXISTS quality_records_grain_created_cursor_idx
 ON aureka_quality.quality_records (measurement_grain, created_at DESC, id) INCLUDE (room_id,status);
CREATE INDEX IF NOT EXISTS quality_records_year_id_active_cover_idx
 ON aureka_quality.quality_records (profile_year,id) INCLUDE (room_id,status,record_date,period_start,measurement_grain) WHERE archived_at IS NULL;
-- Refresh statistics after creating indexes.
ANALYZE aureka_quality.quality_records;
