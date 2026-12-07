-- Bounded operational read of record projections and their reconciliation decisions.
-- The three source tables retain their existing grants and row-level policies.
create or replace function public.aureka_indicator_result_read_page(
  p_year integer,
  p_room bigint,
  p_after_created_at timestamptz,
  p_after_id uuid,
  p_limit integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with page as materialized (
    select r.id, r.room_id, r.profile_year, r.record_date, r.status, r.created_at,
      r.updated_at, r.measurement_grain, r.core_data
    from aureka_quality.quality_records r
    where r.profile_year = p_year
      and (p_room is null or r.room_id = p_room)
      and r.archived_at is null
      and r.status <> 'archived'
      and (
        (p_after_created_at is null and p_after_id is null)
        or (
          r.created_at <= p_after_created_at
          and (r.created_at < p_after_created_at or r.id > p_after_id)
        )
      )
    order by r.created_at desc, r.id
    limit least(greatest(coalesce(p_limit, 1), 1), 500)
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
      'indicator_values', p.core_data->'indicator_values',
      'source_import', p.core_data->'source_import',
      'core_record_date', p.core_data->>'record_date',
      'admission_at', p.core_data->>'admission_at',
      'admit', p.core_data->>'admit',
      'review_rows', coalesce(responses.summary, '[]'::jsonb)
    ) order by p.created_at desc, p.id
  ), '[]'::jsonb)
  from page p
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'record_id', rr.record_id,
      'indicator_id', rr.indicator_id,
      'review_status', rr.review_status,
      'response_code', case when not stored.present then rr.response_code end,
      'response_label', case when not stored.present then rr.response_label end,
      'raw_value', case when not stored.present then rr.raw_value end
    ) order by rr.indicator_id, rr.id) as summary
    from aureka_quality.quality_record_responses rr
    join aureka_quality.indicator_profiles ip on ip.id = rr.indicator_id
    cross join lateral (
      select coalesce(jsonb_typeof(coalesce(
        p.core_data->'indicator_values'->ip.code,
        p.core_data->'indicator_values'->ip.id::text
      )) in ('object', 'array'), false) as present
    ) stored
    where rr.record_id = p.id
      and ip.profile_year = p_year
      and ip.status = 'published' and ip.is_active
      and (p_room is null or ip.room_id = p_room)
  ) responses on true;
$function$;

revoke all on function public.aureka_indicator_result_read_page(integer, bigint, timestamptz, uuid, integer) from public, anon;
grant execute on function public.aureka_indicator_result_read_page(integer, bigint, timestamptz, uuid, integer) to authenticated;
