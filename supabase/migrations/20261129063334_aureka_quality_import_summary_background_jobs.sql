-- S104: one durable, metadata-only export job. No workbook or patient payload.
CREATE TABLE aureka_private.quality_import_summary_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,
 request_id uuid NOT NULL,
 room_id bigint NOT NULL CHECK(room_id>0),
 profile_year integer NOT NULL CHECK(profile_year BETWEEN 2000 AND 2100),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','completed','failed','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz,
 result jsonb,
 UNIQUE(owner_id,request_id),
 CHECK((status='queued' AND finished_at IS NULL AND result IS NULL)
 OR (status='completed' AND finished_at IS NOT NULL AND result IS NOT NULL)
 OR (status IN ('failed','cancelled') AND finished_at IS NOT NULL AND result IS NULL))
);
ALTER TABLE aureka_private.quality_import_summary_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON aureka_private.quality_import_summary_jobs FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX quality_import_summary_jobs_pending ON aureka_private.quality_import_summary_jobs(created_at,id) WHERE status='queued';
CREATE INDEX quality_import_summary_jobs_owner_created ON aureka_private.quality_import_summary_jobs(owner_id,created_at DESC);

-- Explicit worker-owner authorization; never impersonate a JWT.
CREATE FUNCTION aureka_private.quality_import_summary_role(p_owner uuid,p_room bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
 SELECT r.code FROM aureka_system.user_profiles p JOIN aureka_system.app_roles r ON r.id=p.role_id
 WHERE p.user_id=p_owner AND p.is_active AND p.deactivated_at IS NULL
 AND NOT coalesce(p.must_change_password,false) AND r.is_active AND r.code IN ('ADMIN','PMKP','PIC')
 AND (r.code IN ('ADMIN','PMKP') OR p.primary_room_id=p_room OR EXISTS (
 SELECT 1 FROM aureka_system.user_room_assignments a WHERE a.user_id=p_owner AND a.room_id=p_room AND a.is_active))
 LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION aureka_private.quality_import_summary_role(uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION aureka_quality.enqueue_import_summary_job(p_room_id bigint,p_year integer,p_request_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid(); j aureka_private.quality_import_summary_jobs%ROWTYPE;
BEGIN
 IF u IS NULL OR p_request_id IS NULL OR p_room_id IS NULL OR p_room_id<=0 OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100
 OR aureka_private.quality_import_summary_role(u,p_room_id) IS NULL THEN RAISE EXCEPTION 'Akses pekerjaan tidak diberikan.' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('aureka-import-summary:'||u::text,0));
 SELECT * INTO j FROM aureka_private.quality_import_summary_jobs WHERE owner_id=u AND request_id=p_request_id;
 IF FOUND THEN
  IF j.room_id<>p_room_id OR j.profile_year<>p_year THEN RAISE EXCEPTION 'Request ID tidak sesuai cakupan.' USING ERRCODE='22023'; END IF;
  RETURN j.id;
 END IF;
 IF (SELECT count(*) FROM aureka_private.quality_import_summary_jobs WHERE owner_id=u AND created_at>=now()-interval '24 hours')>=10
 OR (SELECT count(*) FROM aureka_private.quality_import_summary_jobs WHERE owner_id=u AND status='queued')>=3 THEN
  RAISE EXCEPTION 'Batas antrean tercapai.' USING ERRCODE='54000';
 END IF;
 INSERT INTO aureka_private.quality_import_summary_jobs(owner_id,request_id,room_id,profile_year) VALUES(u,p_request_id,p_room_id,p_year) RETURNING id INTO j.id;
 RETURN j.id;
END;
$fn$;

CREATE FUNCTION aureka_quality.list_import_summary_jobs(p_room_id bigint,p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid(); v_role text;
BEGIN
 v_role:=aureka_private.quality_import_summary_role(u,p_room_id);
 IF u IS NULL OR p_room_id IS NULL OR p_room_id<=0 OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100 OR v_role IS NULL THEN
 RAISE EXCEPTION 'Akses pekerjaan tidak diberikan.' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('room_id',p_room_id,'year',p_year,'rows',coalesce((
 SELECT jsonb_agg(jsonb_build_object('id',j.id,'status',j.status,'created_at',j.created_at,'finished_at',j.finished_at,
 'result',CASE WHEN j.status='completed' AND (v_role='ADMIN' OR j.result->>'scope'='data_only') THEN j.result ELSE NULL END)
 ORDER BY j.created_at DESC,j.id DESC)
 FROM (SELECT id,status,created_at,finished_at,result FROM aureka_private.quality_import_summary_jobs
 WHERE owner_id=u AND room_id=p_room_id AND profile_year=p_year ORDER BY created_at DESC,id DESC LIMIT 30) j
 ),'[]'::jsonb));
END;
$fn$;

CREATE FUNCTION aureka_quality.cancel_import_summary_job(p_job_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid(); j aureka_private.quality_import_summary_jobs%ROWTYPE;
BEGIN
 SELECT * INTO j FROM aureka_private.quality_import_summary_jobs WHERE id=p_job_id AND owner_id=u FOR UPDATE;
 IF u IS NULL OR NOT FOUND OR aureka_private.quality_import_summary_role(u,j.room_id) IS NULL THEN RAISE EXCEPTION 'Akses pekerjaan tidak diberikan.' USING ERRCODE='42501'; END IF;
 IF j.status='cancelled' THEN RETURN true; END IF;
 IF j.status<>'queued' THEN RETURN false; END IF;
 UPDATE aureka_private.quality_import_summary_jobs SET status='cancelled',finished_at=now() WHERE id=j.id;
 RETURN true;
END;
$fn$;

CREATE FUNCTION aureka_private.run_quality_import_summary_jobs()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE j aureka_private.quality_import_summary_jobs%ROWTYPE; v_role text; v_result jsonb; n integer:=0;
BEGIN
 FOR j IN SELECT * FROM aureka_private.quality_import_summary_jobs WHERE status='queued' ORDER BY created_at,id LIMIT 5 FOR UPDATE SKIP LOCKED LOOP
  BEGIN
   v_role:=aureka_private.quality_import_summary_role(j.owner_id,j.room_id);
   IF v_role IS NULL THEN
    UPDATE aureka_private.quality_import_summary_jobs SET status='failed',finished_at=now() WHERE id=j.id;
   ELSE
    -- Match the existing import-history contract: last 50 owner/unit/year batches.
    SELECT jsonb_build_object('scope',CASE WHEN v_role='ADMIN' THEN 'all_modes' ELSE 'data_only' END,
     'sample_limit',50,'sample_count',count(*),'staging',count(*) FILTER(WHERE b.status='staging'),
     'validated',count(*) FILTER(WHERE b.status='validated'),'committed',count(*) FILTER(WHERE b.status='committed'),
     'cancelled',count(*) FILTER(WHERE b.status='cancelled'),'snapshot_at',clock_timestamp())
    INTO v_result FROM (SELECT status FROM aureka_quality.quality_import_batches
      WHERE created_by=j.owner_id AND room_id=j.room_id AND profile_year=j.profile_year
      AND (import_mode='data_only' OR v_role='ADMIN') ORDER BY created_at DESC,id DESC LIMIT 50) b;
    UPDATE aureka_private.quality_import_summary_jobs SET status='completed',finished_at=now(),result=v_result WHERE id=j.id;
   END IF;
  EXCEPTION WHEN OTHERS THEN
   UPDATE aureka_private.quality_import_summary_jobs SET status='failed',finished_at=now(),result=NULL WHERE id=j.id;
  END;
  n:=n+1;
 END LOOP;
 RETURN n;
END;
$fn$;
REVOKE ALL ON FUNCTION aureka_private.run_quality_import_summary_jobs() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION aureka_quality.enqueue_import_summary_job(bigint,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION aureka_quality.list_import_summary_jobs(bigint,integer) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION aureka_quality.cancel_import_summary_job(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION aureka_quality.enqueue_import_summary_job(bigint,integer,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION aureka_quality.list_import_summary_jobs(bigint,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION aureka_quality.cancel_import_summary_job(uuid) TO authenticated;
SELECT cron.schedule('aureka-quality-import-summary-worker','* * * * *','SELECT aureka_private.run_quality_import_summary_jobs();');
