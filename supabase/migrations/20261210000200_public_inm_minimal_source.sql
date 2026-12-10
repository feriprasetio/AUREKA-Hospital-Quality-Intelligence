-- Public INM calculator-only projection. Same records, order, scope, privileges,
-- fingerprints and clinical engine. Never expose this RPC to visitor roles.
-- Retain form fallbacks for missing/atypical dates and all outpatient records.
-- Preserve all existing indicator objects; raw reviews are only needed when
-- hydration cannot find an existing object under the profile code/ID.
CREATE OR REPLACE FUNCTION public.aureka_live_dashboard_inm_page(p_year integer, p_offset integer, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if p_year is null or p_year not between extract(year from now() at time zone 'Asia/Pontianak')::integer-2
 and extract(year from now() at time zone 'Asia/Pontianak')::integer
 or p_offset is null or p_offset<0 or p_offset>=100000 or p_limit is null or p_limit not between 1 and 400 then
  raise exception 'Invalid source page' using errcode='22023';
 end if;
 return coalesce((
  with profiles as materialized (
   select p.id,p.room_id,p.code from aureka_quality.indicator_profiles p
   where p.profile_year=p_year and p.status='published' and p.is_active and p.indicator_type ilike 'INM%'
  ), page as materialized (
   select r.id,r.room_id,r.profile_year,r.record_date,r.status,r.created_at,r.updated_at,r.measurement_grain,r.core_data
   from aureka_quality.quality_records r where r.profile_year=p_year and r.status='validated' and r.archived_at is null
   and r.room_id in (select room_id from profiles)
   order by r.created_at desc,r.id offset p_offset limit p_limit
  ), reviews as (
   select rr.record_id,jsonb_agg(jsonb_build_object('record_id',rr.record_id,'indicator_id',rr.indicator_id,
    'review_status',rr.review_status,'response_code',case when not stored.present then rr.response_code end,'response_label',case when not stored.present then rr.response_label end,'raw_value',case when not stored.present then rr.raw_value end)
    order by rr.indicator_id,rr.id) as rows
   from aureka_quality.quality_record_responses rr join page r on r.id=rr.record_id join profiles p on p.id=rr.indicator_id
   cross join lateral (select coalesce(jsonb_typeof(coalesce(r.core_data->'indicator_values'->p.code,r.core_data->'indicator_values'->p.id::text)) in ('object','array'),false) as present) stored
   group by rr.record_id
  )
  select jsonb_agg(jsonb_build_object('id',r.id,'room_id',r.room_id,'profile_year',r.profile_year,
   'record_date',r.record_date,'status',r.status,'created_at',r.created_at,'updated_at',r.updated_at,'measurement_grain',r.measurement_grain,
   'indicator_values',r.core_data->'indicator_values','source_import',case when r.core_data->'source_import'->'exclude_from_profile_year_metrics'='true'::jsonb then jsonb_build_object('exclude_from_profile_year_metrics',true) else null end,
   'core_record_date',r.core_data->>'record_date','admission_at',r.core_data->>'admission_at','admit',r.core_data->'admit',
   'form_fields',case when r.room_id=11 or r.record_date is null or r.record_date not between date '1900-01-01' and date '2100-12-31' then r.core_data->'form_fields' end,'form_data',case when r.room_id=11 or r.record_date is null or r.record_date not between date '1900-01-01' and date '2100-12-31' then r.core_data->'form_data' end,'review_rows',coalesce(v.rows,'[]'::jsonb))
   order by r.created_at desc,r.id)
  from page r left join reviews v on v.record_id=r.id
 ),'[]'::jsonb);
end;$function$;
revoke all on function public.aureka_live_dashboard_inm_page(integer,integer,integer) from public,anon,authenticated;
grant execute on function public.aureka_live_dashboard_inm_page(integer,integer,integer) to service_role;
do $guard$begin
 if has_function_privilege('anon','public.aureka_live_dashboard_inm_page(integer,integer,integer)','EXECUTE')
 or has_function_privilege('authenticated','public.aureka_live_dashboard_inm_page(integer,integer,integer)','EXECUTE')
 or not has_function_privilege('service_role','public.aureka_live_dashboard_inm_page(integer,integer,integer)','EXECUTE')
 then raise exception 'Unexpected public INM source privilege';end if;
end;$guard$;
