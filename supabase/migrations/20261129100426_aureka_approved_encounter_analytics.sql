
-- Private pure calculator; the public wrapper is the only route to real source data.
create or replace function aureka_quality.canonical_encounter_cohort(p_rows jsonb,p_year integer,p_as_of date)
returns jsonb language sql immutable security invoker set search_path='' as $$
with encounters as materialized (
 select encounter_id,patient_id,admission_day,discharge_day,source_records
 from jsonb_to_recordset(p_rows) as t(encounter_id uuid,patient_id uuid,admission_day date,discharge_day date,source_records bigint)
 where admission_day<=discharge_day and discharge_day<=p_as_of
), cohort as materialized (
 select e.*,e.discharge_day-e.admission_day los_days
 from encounters e where e.discharge_day>=make_date(p_year,1,1) and e.discharge_day<make_date(p_year+1,1,1)
), evidence as materialized (
 select c.*,
 c.discharge_day<=p_as_of-30 as mature,
 exists(select 1 from encounters n where n.patient_id=c.patient_id and n.encounter_id<>c.encounter_id
 and n.admission_day<=c.discharge_day and n.discharge_day>=c.admission_day) as ambiguous,
 exists(select 1 from encounters n where n.patient_id=c.patient_id and n.encounter_id<>c.encounter_id
 and n.admission_day>c.discharge_day and n.admission_day<=c.discharge_day+30) as repeat_seen
 from cohort c
)
select jsonb_build_object(
 'encounters',count(*),'source_records',coalesce(sum(source_records),0),
 'los_mean_days',round(avg(los_days),2),'los_median_days',percentile_cont(0.5) within group(order by los_days),
 'same_day',count(*) filter(where los_days=0),'one_to_three',count(*) filter(where los_days between 1 and 3),
 'four_to_seven',count(*) filter(where los_days between 4 and 7),'eight_plus',count(*) filter(where los_days>=8),
 'mature_30d',count(*) filter(where mature),'overlap_or_same_day',count(*) filter(where ambiguous),
 'eligible_observed_30d',count(*) filter(where mature and not ambiguous),
 'repeat_observed_30d',count(*) filter(where mature and not ambiguous and repeat_seen))
from evidence;
$$;
revoke all on function aureka_quality.canonical_encounter_cohort(jsonb,integer,date) from public,anon,authenticated,service_role;
create or replace function public.aureka_approved_encounter_analytics(p_year integer,p_room bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 select coalesce(jsonb_agg(to_jsonb(e)),'[]'::jsonb) into v_rows
 from (
  select l.encounter_id,l.patient_id,l.admission_day,l.discharge_day,count(*) source_records
  from aureka_quality.approved_canonical_encounter_links l
  where (p_room is null or l.room_id=p_room) and aureka_system.has_quality_room_access(l.room_id)
   and l.discharge_day>=make_date(p_year,1,1)-30
   and l.admission_day<make_date(p_year+1,1,1)+30
   and l.discharge_day<=v_as_of
  group by l.encounter_id,l.patient_id,l.admission_day,l.discharge_day
 ) e;
 return aureka_quality.canonical_encounter_cohort(v_rows,p_year,v_as_of)||
 jsonb_build_object('year',p_year,'room_id',p_room,'as_of',v_as_of,'basis','approved_encounter_discharge_year_v1');
end;$$;
revoke all on function public.aureka_approved_encounter_analytics(integer,bigint) from public,anon;
grant execute on function public.aureka_approved_encounter_analytics(integer,bigint) to authenticated;
comment on function public.aureka_approved_encounter_analytics(integer,bigint) is 'Distinct approved encounters in authorized room scope. Calendar discharge-year LOS and observed repeat encounters after discharge, not a clinical readmission rate; incomplete coverage, transfer, planned visits and follow-up require independent review.';
do $test$
declare d jsonb;
begin
 d:=aureka_quality.canonical_encounter_cohort('[
 {"encounter_id":"00000000-0000-0000-0000-000000000001","patient_id":"00000000-0000-0000-0000-000000000011","admission_day":"2026-12-27","discharge_day":"2026-12-30","source_records":2},
 {"encounter_id":"00000000-0000-0000-0000-000000000002","patient_id":"00000000-0000-0000-0000-000000000011","admission_day":"2027-01-05","discharge_day":"2027-01-07","source_records":1},
 {"encounter_id":"00000000-0000-0000-0000-000000000003","patient_id":"00000000-0000-0000-0000-000000000012","admission_day":"2026-06-01","discharge_day":"2026-06-01","source_records":1},
 {"encounter_id":"00000000-0000-0000-0000-000000000004","patient_id":"00000000-0000-0000-0000-000000000012","admission_day":"2026-06-01","discharge_day":"2026-06-09","source_records":1}
 ]'::jsonb,2026,'2027-02-01');
 if (d->>'encounters')::int<>3 or (d->>'source_records')::int<>4 or (d->>'same_day')::int<>1
 or (d->>'los_median_days')::numeric<>3 or (d->>'mature_30d')::int<>3 or (d->>'overlap_or_same_day')::int<>2
 or (d->>'eligible_observed_30d')::int<>1 or (d->>'repeat_observed_30d')::int<>1
 then raise exception 'Canonical cohort synthetic fixture failed: %',d;end if;
 d:=aureka_quality.canonical_encounter_cohort('[]'::jsonb,2026,'2026-11-29');
 if (d->>'encounters')::int<>0 or d->'los_mean_days' is distinct from 'null'::jsonb then raise exception 'Empty cohort must not be zero LOS';end if;
 begin perform public.aureka_approved_encounter_analytics(2026,null); raise exception 'Unauthenticated analytics unexpectedly allowed';exception when insufficient_privilege then null;end;
end;$test$;

