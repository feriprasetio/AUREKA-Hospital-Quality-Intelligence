SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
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
source as materialized (
  select
    q.id, q.room_id, r.name as unit_name, q.patient_index_id,
    ARRAY[c.diagnosis,sj.diagnosis,ff."Diagnosa Tegak",fd."Diagnosa Tegak",ff."Diagnosa IGD",fd."Diagnosa IGD",ff."Diagnosa Primer",fd."Diagnosa Primer",ff."Diagnosa Utama",fd."Diagnosa Utama",ff."Diagnosa",fd."Diagnosa",ff."Diagnosa Operasi",fd."Diagnosa Operasi",ff."Diagnosa Sekunder",fd."Diagnosa Sekunder",ff."Diagnosis Sekunder",fd."Diagnosis Sekunder",ff."Diagnosa Pasien",fd."Diagnosa Pasien",ff."Diagnosis Medis",fd."Diagnosis Medis"] AS diagnosis_documents,
    coalesce(q.record_date, q.created_at::date) as episode_date,
    coalesce(nullif(trim(c.medical_record_no),''),nullif(trim(f."No. Rekam Medis"),''),nullif(trim(f."No. RM"),'')) as mrn_raw,
    coalesce(nullif(trim(c.admission_at),''),nullif(trim(f."Tanggal Masuk"),''),nullif(trim(f."Waktu Masuk"),''),nullif(trim(f."Tanggal Dilayani"),'')) as admission_raw,
    coalesce(nullif(trim(c.discharge_at),''),nullif(trim(f."Tanggal Keluar"),'')) as discharge_raw,
    coalesce(nullif(trim(c.los_days),''),nullif(trim(cf."Length of Stay"),''),nullif(trim(cf."Lenght of Stay"),''),nullif(trim(f."Length of Stay"),''),nullif(trim(f."Lenght of Stay"),'')) as los_raw,
    (q.core_data ? 'discharge_at' or form.source_form ? 'Tanggal Keluar') as is_inpatient
  from aureka_quality.quality_records q
  join public.master_rooms r on r.id = q.room_id
  cross join allowed a
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(q.core_data)='object' then q.core_data else '{}'::jsonb end)
    c(medical_record_no text,admission_at text,discharge_at text,los_days text,calculated_fields jsonb,diagnosis text,form_fields jsonb,form_data jsonb)
  cross join lateral (select coalesce(q.core_data->'form_fields',q.core_data->'form_data','{}'::jsonb) source_form) form
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(form.source_form)='object' then form.source_form else '{}'::jsonb end)
    f("No. Rekam Medis" text,"No. RM" text,"Tanggal Masuk" text,"Waktu Masuk" text,"Tanggal Dilayani" text,"Tanggal Keluar" text,"Length of Stay" text,"Lenght of Stay" text)
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(c.calculated_fields)='object' then c.calculated_fields else '{}'::jsonb end)
    cf("Length of Stay" text,"Lenght of Stay" text)
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(q.subject_json)='object' then q.subject_json else '{}'::jsonb end) sj(diagnosis text)
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(c.form_fields)='object' then c.form_fields else '{}'::jsonb end) ff("Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
  cross join lateral pg_catalog.jsonb_to_record(case when pg_catalog.jsonb_typeof(c.form_data)='object' then c.form_data else '{}'::jsonb end) fd("Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
  where q.room_id = any(a.room_ids)
    and q.profile_year = p_year
    and p_year between 2000 and 2100
    and q.measurement_grain = 'patient_episode'
    and q.archived_at is null
    and q.status <> 'archived'
),
calculated as (
  select
    x.id, x.room_id, x.unit_name, x.episode_date, x.is_inpatient, x.discharge_raw,
    aureka_quality.normalize_no_rm(mrn_raw) as mrn_normalized,
    case
      when is_inpatient
        and nullif(trim(discharge_raw), '') is not null
        and trim(los_raw) ~ '^[0-9]+(\.[0-9]+)?$'
        and trim(los_raw)::numeric >= 0
        then trim(los_raw)::numeric
      when is_inpatient
        and admission_raw ~ '^\d{4}-\d{2}-\d{2}'
        and discharge_raw ~ '^\d{4}-\d{2}-\d{2}'
        and pg_catalog.pg_input_is_valid(left(replace(admission_raw, 'T', ' '), 19), 'timestamp without time zone')
        and pg_catalog.pg_input_is_valid(left(replace(discharge_raw, 'T', ' '), 19), 'timestamp without time zone')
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
  from source x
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
$function$;
