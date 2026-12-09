create function public.aureka_dpjp_icd10_workspace(p_room bigint, p_year integer)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
set statement_timeout = '20s'
as $function$
declare
  v_rooms bigint[];
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(), false)
    or not coalesce(public.aureka_has_permission('quality.read.aggregate'), false)
    or not coalesce(public.aureka_has_permission('patient.read.identifiable'), false)
    or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'), false)
    or not coalesce(public.aureka_has_permission('patient.read.quality_profile'), false)
    or (p_year is not null and p_year not between 2000 and 2100)
  then
    raise exception 'Akses rincian diagnosis ditolak.' using errcode = '42501';
  end if;

  select array_agg(m.id) into v_rooms from public.master_rooms m
  where (p_room is null or m.id = p_room) and aureka_system.has_quality_room_access(m.id);
  if v_rooms is null then
    raise exception 'Akses unit ditolak.' using errcode = '42501';
  end if;

  with source as materialized (
    select q.id, q.room_id, q.record_date, q.created_at, q.core_data as c, q.subject_json,
      coalesce(p.diagnosis_documents, d.diagnosis_documents) as documents,
      case when p.discharge_present is not null then p.mrn_normalized else m.mrn_normalized end as no_rm,
      case when p.discharge_present is not null then p.los_days else m.los_days end as los_days
    from aureka_quality.quality_records q
    left join aureka_private.episode_diagnosis_read_projection p on p.record_id = q.id
    left join lateral aureka_private.project_episode_diagnosis(q.core_data,q.subject_json) d on p.record_id is null
    left join lateral aureka_private.project_episode_metrics(q.core_data) m on p.discharge_present is null
    where q.room_id = any(v_rooms) and (p_year is null or q.profile_year = p_year)
      and q.measurement_grain = 'patient_episode' and q.archived_at is null and q.status <> 'archived'
  ), episode_fields as (
    select s.id, s.room_id, s.record_date, s.created_at, s.no_rm, s.los_days, docs.diagnosis,
      coalesce(nullif(btrim(s.c->>'icd10_code'), ''), nullif(btrim(s.c->>'icd10'), ''),
        nullif(btrim(f.fields->>'Kode ICD-10'), ''), nullif(btrim(f.fields->>'ICD-10'), ''),
        nullif(btrim(f.fields->>'Kode Diagnosa'), '')) as explicit_icd10,
      coalesce(nullif(btrim(f.fields->>'Diagnosa Utama'), ''), nullif(btrim(f.fields->>'Diagnosa Primer'), '')) as primary_diagnosis
    from source s
    cross join lateral (select coalesce(s.c->'form_data', '{}'::jsonb) || coalesce(s.c->'form_fields', '{}'::jsonb) as fields) f
    cross join lateral (
      select string_agg(t.document, E'\n' order by t.position) as diagnosis
      from (
        select btrim(v) as document, min(position) as position
        from unnest(s.documents) with ordinality as a(v, position)
        where nullif(btrim(v), '') is not null
          and lower(btrim(v)) is distinct from lower(btrim(s.c->>'patient_name'))
          and lower(btrim(v)) is distinct from lower(btrim(s.subject_json->>'patient_name'))
          and lower(btrim(v)) is distinct from lower(btrim(f.fields->>'Nama Pasien'))
        group by btrim(v)
      ) t
    ) docs
  ), bounded as materialized (
    select e.*, r.name as unit
    from episode_fields e join public.master_rooms r on r.id = e.room_id
    where e.diagnosis is not null or e.explicit_icd10 is not null
    order by e.record_date desc nulls last, e.created_at desc, e.id
    limit 15001
  ), numbered as (
    select b.*, row_number() over (order by record_date desc nulls last, created_at desc, id) as n from bounded b
  )
  select jsonb_build_object(
    'actor', auth.uid(),
    'can_override', coalesce(aureka_system.current_role_code() in ('ADMIN','PMKP'), false),
    'truncated', count(*) > 15000,
    'episodes', coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'room_id', room_id, 'unit', unit, 'diagnosis', diagnosis,
      'no_rm', no_rm, 'los_days', los_days, 'explicit_icd10', explicit_icd10,
      'primary_diagnosis', primary_diagnosis
    ) order by n) filter (where n <= 15000), '[]'::jsonb)
  ) into v_result from numbered;
  return v_result;
end;
$function$;

revoke all on function public.aureka_dpjp_icd10_workspace(bigint, integer) from public, anon;
grant execute on function public.aureka_dpjp_icd10_workspace(bigint, integer) to authenticated;
