SET LOCAL lock_timeout='2s';
CREATE OR REPLACE FUNCTION public.aureka_patient_record_analytics(p_room bigint, p_year integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'aureka_quality', 'aureka_system', 'public'
 SET statement_timeout TO '20s'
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
records_base as materialized (
 select q.id,q.room_id,r.name as unit_name,q.patient_index_id,coalesce(q.record_date,q.created_at::date) episode_date
 from aureka_quality.quality_records q join public.master_rooms r on r.id=q.room_id cross join allowed a
 where q.room_id=any(a.room_ids) and q.profile_year=p_year and p_year between 2000 and 2100
 and q.measurement_grain='patient_episode' and q.archived_at is null and q.status<>'archived'
), source as materialized (
 select b.*,p.diagnosis_documents,p.mrn_normalized,p.is_inpatient,p.discharge_present,p.los_days
 from records_base b join aureka_private.episode_diagnosis_read_projection p on p.record_id=b.id
 where p.discharge_present is not null
 union all
 select b.*,d.diagnosis_documents,m.mrn_normalized,m.is_inpatient,m.discharge_present,m.los_days
 from records_base b join aureka_quality.quality_records q on q.id=b.id
 cross join lateral aureka_private.project_episode_diagnosis(q.core_data,q.subject_json) d
 cross join lateral aureka_private.project_episode_metrics(q.core_data) m
 where not exists(select 1 from aureka_private.episode_diagnosis_read_projection p where p.record_id=b.id and p.discharge_present is not null)
), calculated as (
 select id,room_id,unit_name,episode_date,is_inpatient,discharge_present,mrn_normalized,los_days
 from source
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
-- Reuse the already scoped source; do not scan the full historical view again.
diagnosis_docs as materialized (
 select s.id,s.patient_index_id,x.document
 from source s cross join lateral (
  select distinct btrim(v) document from unnest(s.diagnosis_documents) u(v)
  where nullif(btrim(v),'') is not null
 ) x
), expanded_docs as materialized (
 select d.document,t.term,t.review_required
 from (select distinct document from diagnosis_docs) d
 cross join lateral aureka_quality.expand_clinical_diagnoses(d.document) t
), diagnosis_keys as (
 select d.id,aureka_quality.nara_normalize_diagnosis(t.term) diagnosis_key,bool_or(t.review_required) review_required
 from diagnosis_docs d join expanded_docs t on t.document=d.document
 where not exists(select 1 from aureka_quality.patient_index p where p.patient_id=d.patient_index_id and lower(btrim(p.nama_pasien))=lower(btrim(t.term)))
 group by d.id,aureka_quality.nara_normalize_diagnosis(t.term)
), diagnosis_items as materialized (
 select k.id,
 case when not k.review_required and d.mapping_status in ('validated','proposed') and d.icd10_code ~ '^[A-Z][0-9]{2}(\.[0-9])?$' then d.icd10_code else null end icd10_code,
 case when not k.review_required and d.mapping_status in ('validated','proposed') then d.icd10_title else null end icd10_title
 from diagnosis_keys k left join aureka_quality.nara_icd10_dictionary d on d.diagnosis_key=k.diagnosis_key
),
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
    count(*) filter (where is_inpatient and discharge_present)::integer as discharged_count,
    count(*) filter (where is_inpatient and not discharge_present)::integer as active_count,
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
  'discharged_inpatients', (select count(*)::integer from calculated where is_inpatient and discharge_present),
  'active_inpatients', (select count(*)::integer from calculated where is_inpatient and not discharge_present),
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
$function$;
