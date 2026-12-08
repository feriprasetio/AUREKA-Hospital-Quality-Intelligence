-- Plan with the actual room and cursor so the index seek works for deep pages.
-- The three source tables retain their existing grants and row-level policies.
create or replace function public.aureka_indicator_result_read_page(
  p_year integer,
  p_room bigint,
  p_after_created_at timestamptz,
  p_after_id uuid,
  p_limit integer
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = 'force_custom_plan'
as $function$
begin
  return (
  with bounded as materialized (
    select r.id, r.room_id, r.profile_year, r.record_date, r.status, r.created_at,
      r.updated_at, r.measurement_grain, r.core_data
    from aureka_quality.quality_records r
    where r.profile_year = p_year
      and (p_room is null or r.room_id = p_room)
      and r.archived_at is null
      and r.status <> 'archived'
      and r.created_at <= coalesce(p_after_created_at, 'infinity'::timestamptz)
      and (
        (p_after_created_at is null and p_after_id is null)
        or (
          r.created_at <= p_after_created_at
          and (r.created_at < p_after_created_at or r.id > p_after_id)
        )
      )
    order by r.created_at desc, r.id
    limit least(greatest(coalesce(p_limit, 1), 1), 500)
  ), page as materialized (
    select b.id, b.room_id, b.profile_year, b.record_date, b.status, b.created_at,
      b.updated_at, b.measurement_grain,
      b.core_data->'indicator_values' as indicator_values,
      b.core_data->'source_import' as source_import,
      b.core_data->>'record_date' as core_record_date,
      b.core_data->>'admission_at' as admission_at,
      b.core_data->>'admit' as admit
    from bounded b
  ), profiles as materialized (
    select ip.id, ip.code
    from aureka_quality.indicator_profiles ip
    where ip.profile_year = p_year and ip.status = 'published' and ip.is_active
      and (p_room is null or ip.room_id = p_room)
  ), page_responses as materialized (
    select rr.record_id, rr.indicator_id, rr.id, rr.review_status,
      rr.response_code, rr.response_label, rr.raw_value
    from aureka_quality.quality_record_responses rr
    where rr.record_id = any(array(select page.id from page))
  ), responses as (
    select rr.record_id, jsonb_agg(jsonb_build_object(
      'record_id', rr.record_id,
      'indicator_id', rr.indicator_id,
      'review_status', rr.review_status,
      'response_code', case when not stored.present then rr.response_code end,
      'response_label', case when not stored.present then rr.response_label end,
      'raw_value', case when not stored.present then rr.raw_value end
    ) order by rr.indicator_id, rr.id) as summary
    from page_responses rr
    join page p on p.id = rr.record_id
    join profiles ip on ip.id = rr.indicator_id
    cross join lateral (
      select coalesce(jsonb_typeof(coalesce(
        p.indicator_values->ip.code,
        p.indicator_values->ip.id::text
      )) in ('object', 'array'), false) as present
    ) stored
    group by rr.record_id
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'room_id', p.room_id,
      'profile_year', p.profile_year,
      'record_date', p.record_date,
      'status', p.status,
      'created_at', p.created_at,
      'updated_at', p.updated_at,
      'measurement_grain', p.measurement_grain,
      'indicator_values', p.indicator_values,
      'source_import', p.source_import,
      'core_record_date', p.core_record_date,
      'admission_at', p.admission_at,
      'admit', p.admit,
      'review_rows', coalesce(responses.summary, '[]'::jsonb)
    ) order by p.created_at desc, p.id
  ), '[]'::jsonb)
  from page p
  left join responses on responses.record_id = p.id
  );
end;
$function$;

revoke all on function public.aureka_indicator_result_read_page(integer, bigint, timestamptz, uuid, integer) from public, anon;
grant execute on function public.aureka_indicator_result_read_page(integer, bigint, timestamptz, uuid, integer) to authenticated;

do $verify$
begin
  if not exists (
    select 1 from pg_catalog.pg_proc p join pg_catalog.pg_language l on l.oid=p.prolang
    where p.oid='public.aureka_indicator_result_read_page(integer,bigint,timestamptz,uuid,integer)'::regprocedure
      and l.lanname='plpgsql' and not p.prosecdef
      and p.proconfig @> array['plan_cache_mode=force_custom_plan']
      and not pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
  ) then raise exception 'Indexed indicator reader was not installed'; end if;
end
$verify$;
