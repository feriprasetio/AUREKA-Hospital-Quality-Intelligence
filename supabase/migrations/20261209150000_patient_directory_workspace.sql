-- Match the Logbook field aliases in the episode and invalid-RM readers.
create function aureka_quality.patient_directory_episode_fields(core jsonb)
returns table (
  no_rm text, nama_pasien text, admission text, discharge text,
  diagnosis text, dpjp text, los text, rawat_inap boolean
)
language sql immutable set search_path = '' as $$
  select
    coalesce(core->>'medical_record_no', f->>'No. Rekam Medis', f->>'No. RM'),
    coalesce(nullif(btrim(core->>'patient_name'), ''), nullif(btrim(f->>'Nama Pasien'), '')),
    coalesce(nullif(btrim(core->>'admission_at'), ''), nullif(btrim(f->>'Tanggal Masuk'), ''),
             nullif(btrim(f->>'Waktu Masuk'), ''), nullif(btrim(f->>'Tanggal Dilayani'), '')),
    coalesce(nullif(btrim(core->>'discharge_at'), ''), nullif(btrim(f->>'Tanggal Keluar'), '')),
    coalesce(nullif(btrim(core->>'diagnosis'), ''), nullif(btrim(f->>'Diagnosa Tegak'), ''),
             nullif(btrim(f->>'Diagnosa IGD'), ''), nullif(btrim(f->>'Diagnosa'), ''),
             nullif(btrim(f->>'Diagnosa Operasi'), '')),
    coalesce(nullif(btrim(core->>'dpjp'), ''), nullif(btrim(f->>'DPJP'), ''), nullif(btrim(f->>'Dpjp'), ''),
             nullif(btrim(f->>'Nama Dokter'), ''), nullif(btrim(f->>'Dokter Umum'), ''), nullif(btrim(f->>'Petugas'), ''),
             nullif(btrim(f->>'Nama Terapis'), ''), nullif(btrim(f->>'Nutrisionis'), '')),
    coalesce(core->>'los_days', core->'calculated_fields'->>'Length of Stay',
             core->'calculated_fields'->>'Lenght of Stay', f->>'Length of Stay', f->>'Lenght of Stay'),
    (core ? 'discharge_at' or f ? 'Tanggal Keluar')
  from (select coalesce(core->'form_fields', core->'form_data', '{}'::jsonb) as f) fields;
$$;

revoke all on function aureka_quality.patient_directory_episode_fields(jsonb) from public, anon, authenticated;

-- Keep the private index and Logbook tables behind the existing room access boundary.
-- Invalid numbers are excluded by the index constraint, so the repair filter reads
-- the source episodes instead. In that mode, each invalid episode is one result.
create function public.aureka_patient_directory_page(
  p_room bigint, p_from date, p_to date, p_invalid boolean, p_query text
)
returns table (
  id uuid, no_rm text, nama_pasien text, jenis_kelamin text, tanggal_lahir date,
  first_seen date, last_seen date, total_episode integer, unit_terakhir text,
  diagnosis_terakhir text, invalid_rm boolean
)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select r.id, r.name
    from public.master_rooms r
    where auth.uid() is not null
      and coalesce(aureka_system.password_rotation_complete(), false)
      and coalesce(public.aureka_has_permission('patient.read.identifiable'), false)
      and coalesce(public.aureka_has_permission('patient.read.clinical_detail'), false)
      and coalesce(public.aureka_has_permission('patient.read.quality_profile'), false)
      and (p_room is null or r.id = p_room)
      and aureka_system.has_quality_room_access(r.id)
  ), search as (
    select nullif(btrim(p_query), '') as term,
           replace(replace(replace(btrim(p_query), chr(92), chr(92)||chr(92)), '%', chr(92)||'%'), '_', chr(92)||'_') as literal,
           case when btrim(p_query) ~ '^[0-9 /-]+$'
             then nullif(regexp_replace(p_query, '[^0-9]', '', 'g'), '') end as digits
  ), room_scope as (
    select array(select id from allowed) as ids
  ), candidates as materialized (
    select p.*, p.room_ids <@ r.ids as fully_scoped
    from aureka_quality.patient_index p cross join room_scope r
    where not p_invalid and p.room_ids && r.ids
  ), scoped_visits as (
    select p.patient_id, r.name as unit, q.record_date, q.created_at, q.id, d.nama_pasien, d.diagnosis
    from allowed r
    join aureka_quality.quality_records q on q.room_id = r.id
    left join aureka_private.episode_diagnosis_read_projection x on x.record_id = q.id
    cross join lateral aureka_quality.patient_directory_episode_fields(q.core_data) d
    join candidates p on not p.fully_scoped and (
      p.patient_id = q.patient_index_id or (
        q.patient_index_id is null and p.no_rm = coalesce(x.mrn_normalized, aureka_quality.normalize_no_rm(d.no_rm))
      )
    )
    where q.measurement_grain = 'patient_episode' and q.archived_at is null and q.status <> 'archived'
  ), scoped_latest as (
    select distinct on (patient_id) patient_id, unit, nama_pasien, diagnosis,
      min(record_date) over (partition by patient_id) as first_seen,
      max(record_date) over (partition by patient_id) as last_seen,
      count(*) over (partition by patient_id)::integer as total_episode
    from scoped_visits
    order by patient_id, record_date desc nulls last, created_at desc, id
  ), visible as (
    select p.patient_id, p.no_rm, p.nama_pasien, p.jenis_kelamin, p.tanggal_lahir,
           p.first_seen, p.last_seen, p.total_episode, p.unit_terakhir, p.diagnosis_terakhir
    from candidates p where p.fully_scoped
    union all
    select p.patient_id, p.no_rm, v.nama_pasien, null, null,
           v.first_seen, v.last_seen, v.total_episode, v.unit, v.diagnosis
    from scoped_latest v join candidates p on p.patient_id = v.patient_id
  )
  select p.*, false from visible p cross join search s
  where (p_from is null or p.last_seen >= p_from)
    and (p_to is null or p.last_seen <= p_to)
    and (s.term is null or p.no_rm ilike '%' || s.literal || '%'
         or p.no_rm = aureka_quality.normalize_no_rm(s.term)
         or replace(p.no_rm, '-', '') like '%' || s.digits || '%'
         or p.nama_pasien ilike '%' || s.literal || '%')

  union all

  select q.id, d.no_rm, d.nama_pasien, null, null,
         q.record_date, q.record_date, 1, r.name, d.diagnosis, true
  from allowed r
  join aureka_quality.quality_records q on q.room_id = r.id
  cross join search s
  cross join lateral aureka_quality.patient_directory_episode_fields(q.core_data) d
  where p_invalid and q.measurement_grain = 'patient_episode'
    and q.archived_at is null and q.status <> 'archived'
    and aureka_quality.normalize_no_rm(d.no_rm) is null
    and (p_from is null or q.record_date >= p_from)
    and (p_to is null or q.record_date <= p_to)
    and (s.term is null or d.no_rm ilike '%' || s.literal || '%'
         or d.nama_pasien ilike '%' || s.literal || '%');
$$;

create function public.aureka_patient_directory_detail(p_id uuid, p_room bigint, p_invalid boolean)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select r.id, r.name
    from public.master_rooms r
    where auth.uid() is not null
      and coalesce(aureka_system.password_rotation_complete(), false)
      and coalesce(public.aureka_has_permission('patient.read.identifiable'), false)
      and coalesce(public.aureka_has_permission('patient.read.clinical_detail'), false)
      and coalesce(public.aureka_has_permission('patient.read.quality_profile'), false)
      and (p_room is null or r.id = p_room)
      and aureka_system.has_quality_room_access(r.id)
  ), patient as (
    select p.patient_id, p.no_rm
    from aureka_quality.patient_index p
    where not p_invalid and p.patient_id = p_id and p.room_ids && array(select id from allowed)
  ), visits as (
    select q.id, r.name as unit, q.record_date, q.created_at,
           coalesce(d.admission, q.record_date::text) as masuk, d.discharge as keluar,
           d.diagnosis, d.dpjp, d.los, d.rawat_inap
    from allowed r
    join aureka_quality.quality_records q on q.room_id = r.id
    cross join lateral aureka_quality.patient_directory_episode_fields(q.core_data) d
    where q.measurement_grain = 'patient_episode' and q.archived_at is null and q.status <> 'archived'
      and (
        (p_invalid and q.id = p_id and aureka_quality.normalize_no_rm(d.no_rm) is null)
        or (not p_invalid and (
          q.patient_index_id = (select patient_id from patient)
          or (q.patient_index_id is null and aureka_quality.normalize_no_rm(d.no_rm) = (select no_rm from patient))
        ))
      )
  )
  select jsonb_build_object(
    'diagnosis_terakhir', (select diagnosis from visits where diagnosis is not null
      order by record_date desc nulls last, created_at desc, id limit 1),
    'episodes', (select coalesce(jsonb_agg(to_jsonb(v) - 'created_at'
                  order by v.record_date desc nulls last, v.created_at desc, v.id), '[]'::jsonb) from visits v)
  )
  where exists (select from patient) or (p_invalid and exists (select from visits));
$$;

revoke all on function public.aureka_patient_directory_page(bigint, date, date, boolean, text) from public, anon;
revoke all on function public.aureka_patient_directory_detail(uuid, bigint, boolean) from public, anon;
grant execute on function public.aureka_patient_directory_page(bigint, date, date, boolean, text) to authenticated;
grant execute on function public.aureka_patient_directory_detail(uuid, bigint, boolean) to authenticated;
