
-- Separate source-record coverage from canonical encounters and downstream links.
-- Aggregate only, scope enforced per source room; not a clinical outcome or episode denominator.
create or replace function public.aureka_canonical_encounter_coverage(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
  select s.id,l.status as link_status,e.id encounter_id,
   coalesce(s.status='validated' and s.episode_state in ('source_unique','repeated_key')
   and s.patient_index_id=e.patient_id and s.admission_day=e.admission_day and s.discharge_day=e.discharge_day,false) as live
  from src s join aureka_quality.canonical_encounter_links l on l.record_id=s.id and l.status in ('pending','approved')
  join aureka_quality.canonical_encounters e on e.id=l.encounter_id
 ), approved as materialized(select id,encounter_id from linked where live and link_status='approved')
 select jsonb_build_object('year',p_year,'room_id',p_room,'basis','source_records_and_approved_links_v1',
 'records',(select count(*) from src),
 'ready_technical',(select count(*) from src where status='ready' and episode_state in ('source_unique','repeated_key')),
 'validated_technical',(select count(*) from src where status='validated' and episode_state in ('source_unique','repeated_key')),
 'pending_live',(select count(*) from linked where live and link_status='pending'),
 'approved_records',(select count(*) from approved),
 'canonical_encounters',(select count(distinct encounter_id) from approved),
 'stale_links',(select count(*) from linked where not live),
 'pathway_links',(select count(*) from aureka_quality.clinical_pathway_audits a join approved l on l.id=a.source_quality_record_id
   where a.status<>'archived' and aureka_system.has_quality_room_access(a.room_id)),
 'clinical_review_links',(select count(*) from aureka_quality.clinical_death_audits a join approved l on l.id=a.source_record_id
   where a.status<>'archived' and aureka_system.has_quality_room_access(a.room_id)),
 'consultation_links',(select count(*) from aureka_quality.igd_consultation_audits a join approved l on l.id=a.linked_quality_record_id
   where aureka_system.has_quality_room_access(6)))
 into v_result;
 return v_result;
end;
$$;
revoke all on function public.aureka_canonical_encounter_coverage(integer,bigint) from public,anon;
grant execute on function public.aureka_canonical_encounter_coverage(integer,bigint) to authenticated;
comment on function public.aureka_canonical_encounter_coverage(integer,bigint) is 'Authorized record scope; canonical link counts and exact stored downstream references. Not clinical validation or deduplicated outcome analytics.';

