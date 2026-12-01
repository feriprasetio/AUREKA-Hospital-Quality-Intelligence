SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='90s';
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
   aureka_quality.history_iso_day(coalesce(nullif(btrim(ff."Tanggal Lahir"),''),nullif(btrim(fd."Tanggal Lahir"),''))) dob,
   ARRAY[c.diagnosis,sj.diagnosis,ff."Diagnosa Tegak",fd."Diagnosa Tegak",ff."Diagnosa IGD",fd."Diagnosa IGD",ff."Diagnosa Primer",fd."Diagnosa Primer",ff."Diagnosa Utama",fd."Diagnosa Utama",ff."Diagnosa",fd."Diagnosa",ff."Diagnosa Operasi",fd."Diagnosa Operasi",ff."Diagnosa Sekunder",fd."Diagnosa Sekunder",ff."Diagnosis Sekunder",fd."Diagnosis Sekunder",ff."Diagnosa Pasien",fd."Diagnosa Pasien",ff."Diagnosis Medis",fd."Diagnosis Medis"] diagnosis_documents
   from aureka_quality.quality_records r
   cross join lateral jsonb_to_record(case when jsonb_typeof(r.core_data)='object' then r.core_data else '{}'::jsonb end) c(diagnosis text,form_fields jsonb,form_data jsonb)
   cross join lateral jsonb_to_record(case when jsonb_typeof(r.subject_json)='object' then r.subject_json else '{}'::jsonb end) sj(diagnosis text)
   cross join lateral jsonb_to_record(case when jsonb_typeof(c.form_fields)='object' then c.form_fields else '{}'::jsonb end) ff("Tanggal Lahir" text,"Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
   cross join lateral jsonb_to_record(case when jsonb_typeof(c.form_data)='object' then c.form_data else '{}'::jsonb end) fd("Tanggal Lahir" text,"Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
  where r.profile_year=p_year and r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and r.room_id=any((select aureka_system.quality_read_room_ids())::bigint[])
 ), diagnosis_docs as materialized (
  select r.id,r.patient_index_id,x.document from records r cross join lateral (
   select distinct btrim(v) document from unnest(r.diagnosis_documents) u(v) where nullif(btrim(v),'') is not null
  ) x
 ), expanded_docs as materialized (
  select d.document,t.term,t.review_required from (select distinct document from diagnosis_docs) d
  cross join lateral aureka_quality.expand_clinical_diagnoses(d.document) t
 ), diagnosis_keys as (
  select d.id,aureka_quality.nara_normalize_diagnosis(t.term) diagnosis_key,bool_or(t.review_required) review_required
  from diagnosis_docs d join expanded_docs t on t.document=d.document
  where not exists(select 1 from aureka_quality.patient_index p where p.patient_id=d.patient_index_id and lower(btrim(p.nama_pasien))=lower(btrim(t.term)))
  group by d.id,aureka_quality.nara_normalize_diagnosis(t.term)
 ), items as materialized (
  select k.id,k.review_required,
   case when not k.review_required and d.mapping_status in ('validated','proposed') and d.icd10_code ~ '^[A-Z][0-9]{2}(\.[0-9])?$' then d.icd10_code else null end icd10_code,
   case when not k.review_required and d.mapping_status in ('validated','proposed') then d.icd10_title else null end icd10_title,
   case when k.review_required then 'context_review' else coalesce(d.mapping_status,'unmapped') end coding_status
  from diagnosis_keys k left join aureka_quality.nara_icd10_dictionary d on d.diagnosis_key=k.diagnosis_key
 ),
 -- Verify existing episode evidence only for relevant patients. Uniqueness still
 -- includes every nonarchived record of each relevant patient across rooms/years.
 target_evidence as materialized (
  select h.record_id id,h.episode_id,h.patient_id,h.admission_day,h.discharge_day
  from aureka_quality.historical_episode_evidence h join records r on r.id=h.record_id and r.patient_index_id=h.patient_id
 ), relevant_keys as materialized (
  select distinct patient_id,admission_day,discharge_day from target_evidence
 ), source_values as materialized (
  select q.id,q.patient_index_id,
    ARRAY[c.admission_at,ff."Tanggal Masuk",fd."Tanggal Masuk",sj.admission_at] aa,
    ARRAY[c.discharge_at,ff."Tanggal Keluar",fd."Tanggal Keluar",sj.discharge_at] dd,
    ARRAY[c.medical_record_no,ff."No. Rekam Medis",ff."No. RM",fd."No. Rekam Medis",fd."No. RM"] rr
  from aureka_quality.quality_records q join relevant_keys t on t.patient_id=q.patient_index_id and t.admission_day=aureka_quality.history_iso_day(coalesce(nullif(btrim(q.core_data->>'admission_at'),''),nullif(btrim(q.core_data->'form_fields'->>'Tanggal Masuk'),''),nullif(btrim(q.core_data->'form_data'->>'Tanggal Masuk'),''),nullif(btrim(q.subject_json->>'admission_at'),''))) and t.discharge_day=aureka_quality.history_iso_day(coalesce(nullif(btrim(q.core_data->>'discharge_at'),''),nullif(btrim(q.core_data->'form_fields'->>'Tanggal Keluar'),''),nullif(btrim(q.core_data->'form_data'->>'Tanggal Keluar'),''),nullif(btrim(q.subject_json->>'discharge_at'),'')))
  cross join lateral jsonb_to_record(case when jsonb_typeof(q.core_data)='object' then q.core_data else '{}'::jsonb end) c(admission_at text,discharge_at text,medical_record_no text,form_fields jsonb,form_data jsonb)
  cross join lateral jsonb_to_record(case when jsonb_typeof(q.subject_json)='object' then q.subject_json else '{}'::jsonb end) sj(admission_at text,discharge_at text)
  cross join lateral jsonb_to_record(case when jsonb_typeof(c.form_fields)='object' then c.form_fields else '{}'::jsonb end) ff("Tanggal Masuk" text,"Tanggal Keluar" text,"No. Rekam Medis" text,"No. RM" text)
  cross join lateral jsonb_to_record(case when jsonb_typeof(c.form_data)='object' then c.form_data else '{}'::jsonb end) fd("Tanggal Masuk" text,"Tanggal Keluar" text,"No. Rekam Medis" text,"No. RM" text)
  where q.measurement_grain='patient_episode' and q.archived_at is null and q.status<>'archived' and q.patient_index_id is not null
 ), parsed as materialized (
  select s.id,s.patient_index_id,
    aureka_quality.history_iso_day((select btrim(v) from unnest(s.aa) with ordinality u(v,n) where nullif(btrim(v),'') is not null order by n limit 1)) admission_day,
    aureka_quality.history_iso_day((select btrim(v) from unnest(s.dd) with ordinality u(v,n) where nullif(btrim(v),'') is not null order by n limit 1)) discharge_day,
    aureka_quality.normalize_no_rm((select btrim(v) from unnest(s.rr) with ordinality u(v,n) where nullif(btrim(v),'') is not null order by n limit 1)) rm,
    (select count(distinct aureka_quality.history_iso_day(v)) from unnest(s.aa) u(v) where nullif(btrim(v),'') is not null) a_variants,
    (select count(distinct aureka_quality.history_iso_day(v)) from unnest(s.dd) u(v) where nullif(btrim(v),'') is not null) d_variants,
    (select count(distinct aureka_quality.normalize_no_rm(v)) from unnest(s.rr) u(v) where nullif(btrim(v),'') is not null) rm_variants
  from source_values s
 ), eligible as materialized (
  select s.id,s.patient_index_id,s.admission_day,s.discharge_day from parsed s
  join aureka_quality.patient_index p on p.patient_id=s.patient_index_id and p.no_rm=s.rm
  where s.rm_variants=1 and s.a_variants=1 and s.d_variants=1 and s.discharge_day>=s.admission_day
 ), unique_keys as (
  select patient_index_id,admission_day,discharge_day from eligible
  group by 1,2,3 having count(*)=1
 ), evidence as materialized (
  select h.id,h.episode_id,h.admission_day,h.discharge_day
  from target_evidence h join eligible c on c.id=h.id and c.patient_index_id=h.patient_id and c.admission_day=h.admission_day and c.discharge_day=h.discharge_day
  join unique_keys k on k.patient_index_id=c.patient_index_id and k.admission_day=c.admission_day and k.discharge_day=c.discharge_day
 ),
 age_data as (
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
