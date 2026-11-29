CREATE OR REPLACE FUNCTION public.aureka_canonical_encounter_coverage(p_year integer, p_room bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 or p_year is null or p_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses cakupan encounter ditolak.' using errcode='42501';end if;
 with src as materialized(
  select c.id,c.room_id,c.status,c.episode_state,c.patient_index_id,c.admission_day,c.discharge_day
  from aureka_quality.historical_record_candidates c where c.profile_year=p_year
    and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)
 ), linked as materialized(
  select s.id,l.status as link_status,e.id encounter_id,e.patient_id,
   coalesce(s.status='validated' and s.episode_state in ('source_unique','repeated_key')
   and s.patient_index_id=e.patient_id and s.admission_day=e.admission_day and s.discharge_day=e.discharge_day,false) as live
  from src s join aureka_quality.canonical_encounter_links l on l.record_id=s.id and l.status in ('pending','approved')
  join aureka_quality.canonical_encounters e on e.id=l.encounter_id
 ), approved as materialized(select id,encounter_id,patient_id from linked where live and link_status='approved')
 select jsonb_build_object('year',p_year,'room_id',p_room,'basis','source_records_and_approved_links_v1',
 'records',(select count(*) from src),
 'ready_technical',(select count(*) from src where status='ready' and episode_state in ('source_unique','repeated_key')),
 'validated_technical',(select count(*) from src where status='validated' and episode_state in ('source_unique','repeated_key')),
 'pending_live',(select count(*) from linked where live and link_status='pending'),
 'approved_records',(select count(*) from approved),
 'canonical_encounters',(select count(distinct encounter_id) from approved),
 'stale_links',(select count(*) from linked where not live),
 'pathway_links',(select count(*) from aureka_quality.clinical_pathway_audits a join approved l on l.id=a.source_quality_record_id
   where a.patient_index_id=l.patient_id and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)),
 'clinical_review_links',(select count(*) from aureka_quality.clinical_death_audits a join approved l on l.id=a.source_record_id
   where a.patient_index_id=l.patient_id and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)),
 'consultation_links',(select count(*) from aureka_quality.igd_consultation_audits a join approved l on l.id=a.linked_quality_record_id
   where (p_room is null or p_room=6) and aureka_system.has_quality_room_access(6)))
 into v_result;
 return v_result;
end;
$function$;
CREATE OR REPLACE FUNCTION public.aureka_approved_encounter_analytics(p_year integer, p_room bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;v_as_of date:=(now() at time zone 'Asia/Pontianak')::date;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 or p_year is null or p_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses analitik encounter ditolak.' using errcode='42501';end if;
 -- Read only approved, currently valid links in the authorized room scope.
 -- Include adjacent years for 30-day observation, even across year boundaries.
 with scoped as materialized(
  select l.encounter_id,l.patient_id,l.admission_day,l.discharge_day,count(*) source_records
  from aureka_quality.approved_canonical_encounter_links l
  where (p_room is null or l.room_id=p_room) and aureka_system.has_quality_room_access(l.room_id)
   and l.discharge_day<=v_as_of
  group by l.encounter_id,l.patient_id,l.admission_day,l.discharge_day
 ), bounds as (
  select patient_id,min(admission_day) earliest_admission,max(discharge_day)+30 latest_followup
  from scoped where discharge_day>=make_date(p_year,1,1) and discharge_day<make_date(p_year+1,1,1)
  group by patient_id
 )
 select coalesce(jsonb_agg(to_jsonb(e)),'[]'::jsonb) into v_rows
 from scoped e join bounds b on b.patient_id=e.patient_id
 where e.discharge_day>=b.earliest_admission and e.admission_day<=b.latest_followup;
 return aureka_quality.canonical_encounter_cohort(v_rows,p_year,v_as_of)||
 jsonb_build_object('year',p_year,'room_id',p_room,'as_of',v_as_of,'basis','approved_encounter_discharge_year_v1');
end;$function$;
do $test$ begin
 begin perform public.aureka_canonical_encounter_coverage(2026,null);raise exception 'Unauthenticated coverage accepted';exception when insufficient_privilege then null;end;
 begin perform public.aureka_approved_encounter_analytics(2026,null);raise exception 'Unauthenticated cohort accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.aureka_canonical_encounter_coverage(integer,bigint)','EXECUTE') or has_function_privilege('anon','public.aureka_approved_encounter_analytics(integer,bigint)','EXECUTE') then raise exception 'Unexpected anon grant';end if;
end;$test$;

