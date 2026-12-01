SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
CREATE OR REPLACE FUNCTION public.aureka_multidiagnosis_case_mix(p_year integer, p_room bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or p_year is null or p_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses analitik diagnosis ditolak.' using errcode='42501';end if;
 with records as materialized (
  select r.id,r.room_id,r.status,r.patient_index_id,
   aureka_quality.history_iso_day(coalesce(nullif(btrim(r.core_data->'form_fields'->>'Tanggal Lahir'),''),nullif(btrim(r.core_data->'form_data'->>'Tanggal Lahir'),''))) dob
   from aureka_quality.quality_records r
  where r.profile_year=p_year and r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and r.room_id=any((select aureka_system.quality_read_room_ids())::bigint[])
 ), items as materialized (
  select d.* from aureka_quality.historical_diagnosis_items d join records r on r.id=d.id where d.profile_year=p_year and (p_room is null or d.room_id=p_room) and d.room_id=any((select aureka_system.quality_read_room_ids())::bigint[])
 ), evidence as materialized (
  select e.id,e.episode_id,e.admission_day,e.discharge_day from aureka_quality.historical_verified_evidence e join records r on r.id=e.id where e.episode_id is not null and e.profile_year=p_year and (p_room is null or e.room_id=p_room) and e.room_id=any((select aureka_system.quality_read_room_ids())::bigint[])
 ), age_data as (
  select r.id,case when r.dob<=e.admission_day and extract(year from age(e.admission_day,r.dob)) between 0 and 120 then extract(year from age(e.admission_day,r.dob))::int end age_years
  from records r join evidence e on e.id=r.id
 ), age_bands as (
  select id,case when age_years<1 then '<1' when age_years<5 then '1–4' when age_years<18 then '5–17' when age_years<45 then '18–44' when age_years<65 then '45–64' else '65+' end band
  from age_data where age_years is not null
 ), codes as (
  select id,icd10_code,min(icd10_title) title,bool_or(coding_status='validated') validated
  from items where icd10_code is not null group by 1,2
 ), per_record as (
  select id,count(*) terms,count(distinct icd10_code) codes from items group by id
 ), grouped as (
  select c.icd10_code code,min(c.title) title,count(*) n,count(*) filter(where c.validated) validated_n,count(*) filter(where not c.validated) proposed_n,
  count(e.episode_id) closed_n,
  round(avg((e.discharge_day-e.admission_day)::numeric),2) mean_los,
  round((percentile_cont(.5) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) median_los,
  round((percentile_cont(.25) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) p25_los,
  round((percentile_cont(.75) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) p75_los
  from codes c left join evidence e on e.id=c.id group by c.icd10_code having count(*)>=5
 ), age_groups as (
  select a.band,c.icd10_code code,count(*) n,round(avg((e.discharge_day-e.admission_day)::numeric),2) mean_los
  from age_bands a join codes c on c.id=a.id join evidence e on e.id=a.id
  group by a.band,c.icd10_code having count(*)>=5 order by count(*) desc,a.band,c.icd10_code limit 100
 ), unit_groups as (
  select m.name unit,c.icd10_code code,count(*) n,count(e.episode_id) closed_n,
   round(avg((e.discharge_day-e.admission_day)::numeric),2) mean_los
  from codes c join records r on r.id=c.id join public.master_rooms m on m.id=r.room_id left join evidence e on e.id=c.id
  group by m.name,c.icd10_code having count(*)>=5 order by count(*) desc,m.name,c.icd10_code limit 100
 )
 select jsonb_build_object('year',p_year,'room_id',p_room,'records',(select count(*) from records),
 'records_with_terms',(select count(*) from per_record),'terms',(select count(*) from items),
 'records_multi_diagnosis',(select count(*) from per_record where terms>1),
 'coded_records',(select count(*) from per_record where codes>0),
 'coded_terms',(select count(*) from items where icd10_code is not null),
 'validated_terms',(select count(*) from items where icd10_code is not null and coding_status='validated'),
 'proposed_terms',(select count(*) from items where icd10_code is not null and coding_status='proposed'),
 'context_review_terms',(select count(*) from items where review_required),
 'unmapped_terms',(select count(*) from items where icd10_code is null and not review_required),
 'closed_source_verified',(select count(*) from evidence),
 'multi_code_records',(select count(*) from per_record where codes>1),
 'top_codes',coalesce((select jsonb_agg(jsonb_build_object('code',code,'title',title,'n',n,'validated_n',validated_n,'proposed_n',proposed_n,'closed_n',closed_n,
 'mean_los',case when closed_n>=5 then mean_los end,'median_los',case when closed_n>=5 then median_los end,'p25_los',case when closed_n>=5 then p25_los end,'p75_los',case when closed_n>=5 then p75_los end) order by n desc,code) from (select * from grouped order by n desc,code limit 50) g),'[]'),
 'unit_groups',coalesce((select jsonb_agg(jsonb_build_object('unit',unit,'code',code,'n',n,'closed_n',closed_n,'mean_los',case when closed_n>=5 then mean_los end) order by n desc,unit,code) from unit_groups),'[]'),
 'age_known_closed',(select count(*) from age_bands),
 'age_groups',coalesce((select jsonb_agg(to_jsonb(g) order by n desc,band,code) from age_groups g),'[]'),
 'minimum_group',5,'basis','all_nonarchived_records_including_unvalidated','method','multi_label_descriptive_v1')
 into v_result;
 return v_result;
end;
$function$;
