-- Cache deterministic segmentation by source fingerprint, never store duplicate raw documents.
-- A newly changed document misses cache and is parsed live. Dictionary changes remain live.
create table if not exists aureka_quality.diagnosis_split_cache(
 document_hash text primary key check(length(document_hash)=64),
 terms jsonb not null check(jsonb_typeof(terms)='array'),
 cached_at timestamptz not null default now()
);
alter table aureka_quality.diagnosis_split_cache enable row level security;
revoke all on aureka_quality.diagnosis_split_cache from public,anon,authenticated;
with documents as materialized (
 select distinct btrim(v) document
 from aureka_quality.quality_records r
 cross join lateral unnest(array[r.core_data->>'diagnosis',r.subject_json->>'diagnosis',
 r.core_data->'form_fields'->>'Diagnosa Tegak',r.core_data->'form_data'->>'Diagnosa Tegak',r.core_data->'form_fields'->>'Diagnosa IGD',r.core_data->'form_data'->>'Diagnosa IGD',
 r.core_data->'form_fields'->>'Diagnosa Primer',r.core_data->'form_data'->>'Diagnosa Primer',r.core_data->'form_fields'->>'Diagnosa Utama',r.core_data->'form_data'->>'Diagnosa Utama',
 r.core_data->'form_fields'->>'Diagnosa',r.core_data->'form_data'->>'Diagnosa',r.core_data->'form_fields'->>'Diagnosa Operasi',r.core_data->'form_data'->>'Diagnosa Operasi',
 r.core_data->'form_fields'->>'Diagnosa Sekunder',r.core_data->'form_data'->>'Diagnosa Sekunder',r.core_data->'form_fields'->>'Diagnosis Sekunder',r.core_data->'form_data'->>'Diagnosis Sekunder',
 r.core_data->'form_fields'->>'Diagnosa Pasien',r.core_data->'form_data'->>'Diagnosa Pasien',r.core_data->'form_fields'->>'Diagnosis Medis',r.core_data->'form_data'->>'Diagnosis Medis']) u(v)
 where r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived' and nullif(btrim(v),'') is not null
 union
 select distinct btrim(p.diagnosis_terakhir) from aureka_quality.patient_index p where nullif(btrim(p.diagnosis_terakhir),'') is not null
)
insert into aureka_quality.diagnosis_split_cache(document_hash,terms)
select encode(sha256(convert_to(document,'UTF8')),'hex'),
 coalesce((select jsonb_agg(to_jsonb(t)) from aureka_quality.split_clinical_diagnoses(document) t),'[]'::jsonb)
from documents on conflict(document_hash) do nothing;
create or replace function aureka_quality.cached_clinical_diagnoses(p_text text)
returns table(term text,review_required boolean)
language plpgsql stable security invoker set search_path='' as $f$
declare v jsonb;
begin
 if p_text is null then return;end if;
 select c.terms into v from aureka_quality.diagnosis_split_cache c where c.document_hash=encode(sha256(convert_to(btrim(p_text),'UTF8')),'hex');
 if found then return query select t.term,t.review_required from jsonb_to_recordset(v) as t(term text,review_required boolean);
 else return query select t.term,t.review_required from aureka_quality.split_clinical_diagnoses(p_text) t;end if;
end;
$f$;
revoke all on function aureka_quality.cached_clinical_diagnoses(text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION aureka_quality.expand_clinical_diagnoses(p_text text)
 RETURNS TABLE(term text, review_required boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare r record; pieces text[]; v text;
begin
 for r in select * from aureka_quality.cached_clinical_diagnoses(p_text) loop
  if not r.review_required and r.term !~* '(^|[^[:alnum:]])(susp|suspek|suspect(ed)?|ddx?|rule out|r/o|observasi|obs)([^[:alnum:]]|$)'
   and r.term !~ '[()]' and not exists(select 1 from aureka_quality.nara_icd10_dictionary d where d.diagnosis_key=aureka_quality.nara_normalize_diagnosis(r.term)) then
   pieces:=regexp_split_to_array(r.term,'[[:space:]]+(dan|and)[[:space:]]+','i');
   if cardinality(pieces)>1 and not exists(select 1 from unnest(pieces) p where not exists(select 1 from aureka_quality.nara_icd10_dictionary d where d.diagnosis_key=aureka_quality.nara_normalize_diagnosis(p) and d.mapping_status in ('proposed','validated') and d.icd10_code is not null)) then
    foreach v in array pieces loop term:=btrim(v);review_required:=false;return next;end loop;continue;
   end if;
  end if;
  term:=r.term;review_required:=r.review_required or r.term ~* '(^|[^[:alnum:]])(susp|suspek|suspect(ed)?|ddx?|rule out|r/o|observasi|obs)([^[:alnum:]]|$)';return next;
 end loop;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.aureka_patient_record_analytics(p_room bigint, p_year integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'aureka_quality', 'aureka_system', 'public'
AS $function$
with allowed as (
  select coalesce(array_agg(r.id), '{}'::bigint[]) as room_ids
  from public.master_rooms r
  where auth.uid() is not null
    and coalesce(aureka_system.password_rotation_complete(),false)
    and coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
    and aureka_system.has_quality_room_access(r.id)
    and (p_room is null or r.id = p_room)
),
source as (
  select
    q.id,
    q.room_id,
    r.name as unit_name,
    coalesce(q.record_date, q.created_at::date) as episode_date,
    q.created_at,
    q.core_data as c,
    coalesce(q.core_data->'form_fields', q.core_data->'form_data', '{}'::jsonb) as f
  from aureka_quality.quality_records q
  join public.master_rooms r on r.id = q.room_id
  cross join allowed a
  where q.room_id = any(a.room_ids)
    and q.profile_year = p_year
    and p_year between 2000 and 2100
    and q.measurement_grain = 'patient_episode'
    and q.archived_at is null
    and q.status <> 'archived'
),
raw as (
  select
    s.*,
    coalesce(
      nullif(trim(c->>'medical_record_no'), ''),
      nullif(trim(f->>'No. Rekam Medis'), ''),
      nullif(trim(f->>'No. RM'), '')
    ) as mrn_raw,
    coalesce(
      nullif(trim(c->>'diagnosis'), ''),
      nullif(trim(f->>'Diagnosa Tegak'), ''),
      nullif(trim(f->>'Diagnosa IGD'), ''),
      nullif(trim(f->>'Diagnosa'), ''),
      nullif(trim(f->>'Diagnosa Operasi'), ''),
      nullif(trim(f->>'Diagnosa Pasien'), ''),
      nullif(trim(f->>'Diagnosis Medis'), '')
    ) as diagnosis,
    coalesce(
      nullif(trim(c->>'icd10_code'), ''),
      nullif(trim(c->>'icd10'), ''),
      nullif(trim(f->>'Kode ICD-10'), ''),
      nullif(trim(f->>'ICD-10'), ''),
      nullif(trim(f->>'Kode Diagnosa'), '')
    ) as icd_raw,
    coalesce(
      nullif(trim(c->>'admission_at'), ''),
      nullif(trim(f->>'Tanggal Masuk'), ''),
      nullif(trim(f->>'Waktu Masuk'), ''),
      nullif(trim(f->>'Tanggal Dilayani'), '')
    ) as admission_raw,
    coalesce(
      nullif(trim(c->>'discharge_at'), ''),
      nullif(trim(f->>'Tanggal Keluar'), '')
    ) as discharge_raw,
    coalesce(
      nullif(trim(c->>'los_days'), ''),
      nullif(trim(c->'calculated_fields'->>'Length of Stay'), ''),
      nullif(trim(c->'calculated_fields'->>'Lenght of Stay'), ''),
      nullif(trim(f->>'Length of Stay'), ''),
      nullif(trim(f->>'Lenght of Stay'), '')
    ) as los_raw,
    (c ? 'discharge_at' or f ? 'Tanggal Keluar') as is_inpatient
  from source s
),
calculated as (
  select
    x.*,
    aureka_quality.normalize_no_rm(mrn_raw) as mrn_normalized,
    substring(
      upper(coalesce(nullif(trim(icd_raw), ''), diagnosis, ''))
      from '[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?'
    ) as icd10_code,
    case
      when is_inpatient
        and nullif(trim(discharge_raw), '') is not null
        and trim(los_raw) ~ '^[0-9]+(\.[0-9]+)?$'
        and trim(los_raw)::numeric >= 0
        then trim(los_raw)::numeric
      when is_inpatient
        and admission_raw ~ '^\d{4}-\d{2}-\d{2}'
        and discharge_raw ~ '^\d{4}-\d{2}-\d{2}'
        and left(replace(discharge_raw, 'T', ' '), 19) >= left(replace(admission_raw, 'T', ' '), 19)
        then greatest(
          1,
          ceil(extract(epoch from (
            left(replace(discharge_raw, 'T', ' '), 19)::timestamp
            - left(replace(admission_raw, 'T', ' '), 19)::timestamp
          )) / 86400.0)
        )::numeric
      else null::numeric
    end as los_days
  from raw x
),
monthly as (
  select
    m.month_no,
    count(c.id)::integer as episode_count
  from generate_series(1, 12) as m(month_no)
  left join calculated c
    on extract(year from c.episode_date)::integer = p_year
   and extract(month from c.episode_date)::integer = m.month_no
  group by m.month_no
),
diagnosis_items as materialized (select d.id,d.icd10_code,d.icd10_title from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id),
split_codes as (
 select distinct d.id,d.icd10_code code,coalesce(d.icd10_title,d.icd10_code) diagnosis
 from diagnosis_items d
 where d.icd10_code is not null
), top_icd10 as (
 select code,min(diagnosis) diagnosis,count(distinct id)::integer episode_count
 from split_codes group by code having count(distinct id)>=5 order by count(distinct id) desc,code limit 10
),
unit_summary as (
  select
    room_id,
    unit_name,
    count(*)::integer as episode_count,
    count(*) filter (where is_inpatient)::integer as inpatient_count,
    count(*) filter (where is_inpatient and discharge_raw is not null)::integer as discharged_count,
    count(*) filter (where is_inpatient and discharge_raw is null)::integer as active_count,
    round(avg(los_days)::numeric, 2) as average_los,
    count(los_days)::integer as los_count
  from calculated
  group by room_id, unit_name
),
los_bands as (
  select
    b.band_order,
    b.label,
    count(c.id)::integer as episode_count
  from (values
    (1, '0 hari'),
    (2, '1–3 hari'),
    (3, '4–7 hari'),
    (4, '8–14 hari'),
    (5, '15 hari atau lebih')
  ) as b(band_order, label)
  left join calculated c on
    (b.band_order = 1 and c.los_days = 0)
    or (b.band_order = 2 and c.los_days between 1 and 3)
    or (b.band_order = 3 and c.los_days between 4 and 7)
    or (b.band_order = 4 and c.los_days between 8 and 14)
    or (b.band_order = 5 and c.los_days >= 15)
  group by b.band_order, b.label
)
select jsonb_build_object(
  'allowed', (select cardinality(room_ids) > 0 from allowed),
  'year', p_year,
  'scope_room_id', p_room,
  'episodes', (select count(*)::integer from calculated),
  'unique_patients', (select count(distinct mrn_normalized)::integer from calculated where mrn_normalized is not null),
  'inpatient_episodes', (select count(*)::integer from calculated where is_inpatient),
  'discharged_inpatients', (select count(*)::integer from calculated where is_inpatient and discharge_raw is not null),
  'active_inpatients', (select count(*)::integer from calculated where is_inpatient and discharge_raw is null),
  'valid_mrn', (select count(*)::integer from calculated where mrn_normalized is not null),
  'invalid_mrn', (select count(*)::integer from calculated where mrn_normalized is null),
  'diagnosis_available', (select count(distinct d.id)::integer from diagnosis_items d),
  'diagnosis_missing', (select count(*)::integer from calculated)-(select count(distinct d.id)::integer from diagnosis_items d),
  'icd10_coded', (select count(distinct id)::integer from split_codes),
  'diagnosis_uncoded', (select count(distinct d.id)::integer from diagnosis_items d)-(select count(distinct id)::integer from split_codes),
  'los_count', (select count(*)::integer from calculated where los_days is not null),
  'average_los', (select round(avg(los_days)::numeric, 2) from calculated where los_days is not null),
  'monthly', (
    select coalesce(
      jsonb_agg(jsonb_build_object('month', month_no, 'count', episode_count) order by month_no),
      '[]'::jsonb
    ) from monthly
  ),
  'top_icd10', (
    select coalesce(
      jsonb_agg(jsonb_build_object('code', code, 'diagnosis', diagnosis, 'count', episode_count) order by episode_count desc, code),
      '[]'::jsonb
    ) from top_icd10
  ),
  'los_bands', (
    select coalesce(
      jsonb_agg(jsonb_build_object('label', label, 'count', episode_count) order by band_order),
      '[]'::jsonb
    ) from los_bands
  ),
  'units', (
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'unit', unit_name,
        'episodes', episode_count,
        'inpatient', inpatient_count,
        'discharged', discharged_count,
        'active', active_count,
        'average_los', average_los,
        'los_count', los_count
      ) order by episode_count desc, unit_name),
      '[]'::jsonb
    ) from unit_summary
  )
);
$function$
;
