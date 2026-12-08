-- Fixed, read-only source contracts for the four existing landing-page sections.
-- Only the trusted Edge runtime can call these source RPCs. No guest access to records.
create or replace function public.aureka_live_dashboard_periods()
returns jsonb language sql stable security definer set search_path='' as $$
 with bounds as (select date_trunc('month',now() at time zone 'Asia/Pontianak')::date as cutoff),
 periods as (
  select distinct to_char(q.record_date,'YYYY-MM') as period
  from aureka_quality.quality_records q cross join bounds b
  where q.status='validated' and q.archived_at is null and q.record_date<b.cutoff
   and q.record_date>=b.cutoff-interval '24 months'
   and exists(select 1 from aureka_quality.indicator_profiles p
    where p.room_id=q.room_id and p.profile_year=q.profile_year and p.status='published' and p.is_active and p.indicator_type ilike 'INM%')
  order by period desc limit 3
 )
 select coalesce(jsonb_agg(period order by period desc),'[]'::jsonb) from periods
$$;
revoke all on function public.aureka_live_dashboard_periods() from public,anon,authenticated;
grant execute on function public.aureka_live_dashboard_periods() to service_role;

create or replace function public.aureka_live_dashboard_inm_scope(p_year integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_year is null or p_year not between extract(year from now() at time zone 'Asia/Pontianak')::integer-2
 and extract(year from now() at time zone 'Asia/Pontianak')::integer then
  raise exception 'Invalid source period' using errcode='22023';
 end if;
 return aureka_system.inm_source_fingerprint(p_year)||jsonb_build_object('profile_rows',coalesce((
  select jsonb_agg(jsonb_build_object(
   'id',p.id,'room_id',p.room_id,'code',p.code,'title',p.title,'indicator_type',p.indicator_type,'category',p.category,
   'unit_of_measure',p.unit_of_measure,'target_text',p.target_text,'target_operator',p.target_operator,'target_value',p.target_value,
   'numerator_definition',p.numerator_definition,'denominator_definition',p.denominator_definition,'measurement_grain',p.measurement_grain,
   'schema_json',p.schema_json,'options_json',p.options_json,'version',p.version,'profile_year',p.profile_year
  ) order by p.room_id,p.code,p.id)
  from aureka_quality.indicator_profiles p where p.profile_year=p_year and p.status='published' and p.is_active and p.indicator_type ilike 'INM%'
 ),'[]'::jsonb));
end;$$;
revoke all on function public.aureka_live_dashboard_inm_scope(integer) from public,anon,authenticated;
grant execute on function public.aureka_live_dashboard_inm_scope(integer) to service_role;

-- No broad service_role grants on operational schemas. This server-only read is bounded
-- to the canonical validated INM cohort and projected calculation fields.
create or replace function public.aureka_live_dashboard_inm_page(p_year integer,p_offset integer,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_year is null or p_year not between extract(year from now() at time zone 'Asia/Pontianak')::integer-2
 and extract(year from now() at time zone 'Asia/Pontianak')::integer
 or p_offset is null or p_offset<0 or p_offset>=100000 or p_limit is null or p_limit not between 1 and 400 then
  raise exception 'Invalid source page' using errcode='22023';
 end if;
 return coalesce((
  with profiles as materialized (
   select p.id,p.room_id from aureka_quality.indicator_profiles p
   where p.profile_year=p_year and p.status='published' and p.is_active and p.indicator_type ilike 'INM%'
  ), page as materialized (
   select r.id,r.room_id,r.profile_year,r.record_date,r.status,r.created_at,r.updated_at,r.measurement_grain,r.core_data
   from aureka_quality.quality_records r where r.profile_year=p_year and r.status='validated' and r.archived_at is null
   and r.room_id in (select room_id from profiles)
   order by r.created_at desc,r.id offset p_offset limit p_limit
  ), reviews as (
   select rr.record_id,jsonb_agg(jsonb_build_object('record_id',rr.record_id,'indicator_id',rr.indicator_id,
    'review_status',rr.review_status,'response_code',rr.response_code,'response_label',rr.response_label,'raw_value',rr.raw_value)
    order by rr.indicator_id,rr.id) as rows
   from aureka_quality.quality_record_responses rr join page r on r.id=rr.record_id join profiles p on p.id=rr.indicator_id
   group by rr.record_id
  )
  select jsonb_agg(jsonb_build_object('id',r.id,'room_id',r.room_id,'profile_year',r.profile_year,
   'record_date',r.record_date,'status',r.status,'created_at',r.created_at,'updated_at',r.updated_at,'measurement_grain',r.measurement_grain,
   'indicator_values',r.core_data->'indicator_values','source_import',r.core_data->'source_import',
   'core_record_date',r.core_data->>'record_date','admission_at',r.core_data->>'admission_at','admit',r.core_data->'admit',
   'form_fields',r.core_data->'form_fields','form_data',r.core_data->'form_data','review_rows',coalesce(v.rows,'[]'::jsonb))
   order by r.created_at desc,r.id)
  from page r left join reviews v on v.record_id=r.id
 ),'[]'::jsonb);
end;$$;
revoke all on function public.aureka_live_dashboard_inm_page(integer,integer,integer) from public,anon,authenticated;
grant execute on function public.aureka_live_dashboard_inm_page(integer,integer,integer) to service_role;

create or replace function public.aureka_live_dashboard_aggregates()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_cutoff date:=date_trunc('month',now() at time zone 'Asia/Pontianak')::date;
 v_year integer:=extract(year from v_cutoff-interval '1 day')::integer;
 v_start date:=make_date(v_year,1,1);
 v_now text:=to_char(now() at time zone 'Asia/Pontianak','YYYY-MM-DD');
 v_safety jsonb:='{}'::jsonb; v_risk jsonb:='{}'::jsonb;
 v_part jsonb;
begin
 -- KP excludes drafts and records without a documented incident date.
 -- Fixed hospital-wide partitions; no unit, diagnosis, reporter, or free-text filters.
 select aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',to_char(m,'YYYY-MM'),'count',n) order by m),'[]'::jsonb))
 into v_part from (
  select date_trunc('month',i.incident_date)::date m,count(*) n
  from aureka_patient_safety.incidents i
  where i.status in ('submitted','under_review','investigation','closed')
   and i.incident_date>=v_start and i.incident_date<v_cutoff group by 1
 ) s;
 if jsonb_array_length(v_part)>0 then v_safety:=v_safety||jsonb_build_object('monthly',v_part);end if;
 select aureka_system.publication_safe_partition(jsonb_build_array(jsonb_build_object('label','Terbuka','count',count(*) filter(where i.status in ('submitted','under_review','investigation'))),jsonb_build_object('label','Ditutup','count',count(*) filter(where i.status='closed'))))
 into v_part from aureka_patient_safety.incidents i
 where i.status in ('submitted','under_review','investigation','closed') and i.incident_date>=v_start and i.incident_date<v_cutoff;
 if jsonb_array_length(v_part)>0 then v_safety:=v_safety||jsonb_build_object('actions',v_part);end if;
 -- Only canonical classification codes are permitted. Unknown classifications suppress the partition.
 with classified as (
  select case upper(btrim(i.incident_type))
   when 'KPC' then 'KPC' when 'KNC' then 'KNC' when 'KTC' then 'KTC' when 'KTD' then 'KTD' when 'SENTINEL' then 'Sentinel' else null end as label
  from aureka_patient_safety.incidents i where i.status in ('submitted','under_review','investigation','closed') and i.incident_date>=v_start and i.incident_date<v_cutoff
 ), groups as (select label,count(*) n from classified group by label)
 select case when count(*) filter(where label is null)>0 then '[]'::jsonb else aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',label,'count',n) order by label),'[]'::jsonb)) end
 into v_part from groups;
 if jsonb_array_length(v_part)>0 then v_safety:=v_safety||jsonb_build_object('classifications',v_part);end if;

 -- Risk inventory is current, not annual incidence. Labels come from a fixed enum.
 with groups as (select risk_level label,count(*) n from aureka_risk.risk_register group by risk_level)
 select case when count(*) filter(where label is null or label not in ('Sangat Rendah','Rendah','Sedang','Tinggi','Sangat Tinggi'))>0 then '[]'::jsonb else aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',label,'count',n) order by label),'[]'::jsonb)) end
 into v_part from groups;
 if jsonb_array_length(v_part)>0 then v_risk:=v_risk||jsonb_build_object('levels',v_part);end if;
 -- Status pengendalian is not a causal effectiveness measure.
 select aureka_system.publication_safe_partition(jsonb_build_array(
  jsonb_build_object('label','Terkendali/diterima','count',count(*) filter(where status in ('Controlled','Accepted'))),
  jsonb_build_object('label','Belum terkendali','count',count(*) filter(where status in ('Open','In Progress')))))
 into v_part from aureka_risk.risk_register;
 if jsonb_array_length(v_part)>0 then v_risk:=v_risk||jsonb_build_object('controls',v_part);end if;
 select aureka_system.publication_safe_partition(coalesce(jsonb_agg(jsonb_build_object('label',to_char(m,'YYYY-MM'),'count',n) order by m),'[]'::jsonb))
 into v_part from (
  select date_trunc('month',r.created_at at time zone 'Asia/Pontianak')::date m,count(*) n
  from aureka_risk.risk_register r
  where r.created_at>=v_start::timestamp at time zone 'Asia/Pontianak' and r.created_at<v_cutoff::timestamp at time zone 'Asia/Pontianak'
  group by 1
 ) s;
 if jsonb_array_length(v_part)>0 then v_risk:=v_risk||jsonb_build_object('monthly',v_part);end if;
 return jsonb_build_object(
  'safety',case when v_safety='{}'::jsonb then null else jsonb_build_object('period',v_year::text,'payload',v_safety) end,
  'risk',case when v_risk='{}'::jsonb then null else jsonb_build_object('period','Posisi '||v_now||' / tren '||v_year::text,'payload',v_risk) end
 );
end;$$;
revoke all on function public.aureka_live_dashboard_aggregates() from public,anon,authenticated;
grant execute on function public.aureka_live_dashboard_aggregates() to service_role;
do $$begin
 if has_function_privilege('anon','public.aureka_live_dashboard_aggregates()','EXECUTE')
 or has_function_privilege('authenticated','public.aureka_live_dashboard_aggregates()','EXECUTE')
 or has_function_privilege('anon','public.aureka_live_dashboard_inm_scope(integer)','EXECUTE')
 or has_function_privilege('authenticated','public.aureka_live_dashboard_inm_scope(integer)','EXECUTE')
 or has_function_privilege('anon','public.aureka_live_dashboard_inm_page(integer,integer,integer)','EXECUTE')
 or has_function_privilege('authenticated','public.aureka_live_dashboard_inm_page(integer,integer,integer)','EXECUTE')
 or has_function_privilege('anon','public.aureka_live_dashboard_periods()','EXECUTE')
 or has_function_privilege('authenticated','public.aureka_live_dashboard_periods()','EXECUTE')
 then raise exception 'Private live source RPC exposed';end if;
end;$$;
