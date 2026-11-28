CREATE OR REPLACE FUNCTION public.aureka_care_pattern_summary(p_room bigint, p_year integer, p_include_ready boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_named boolean; v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
    or not coalesce(aureka_system.password_rotation_complete(),false)
    or p_year is null or p_year not between 2000 and 2100
    or not exists(select 1 from public.master_rooms m where (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
  then raise exception 'Akses pola perawatan ditolak.' using errcode='42501'; end if;
  v_named := coalesce(public.aureka_has_permission('hr.read.performance'),false);
  with records as materialized (
    select r.id,r.room_id,r.status,
      coalesce(nullif(btrim(r.core_data->>'discharge_at'),''),nullif(btrim(r.core_data->'form_fields'->>'Tanggal Keluar'),''),nullif(btrim(r.core_data->'form_data'->>'Tanggal Keluar'),'')) discharge_raw
    from aureka_quality.quality_records r
    where r.profile_year=p_year and r.measurement_grain='patient_episode' and r.archived_at is null
      and (r.status='validated' or (p_include_ready is true and r.status='ready'))
      and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
  ), visit_input as (
    select r.id,case lower(btrim(rr.response_label))
        when 'visite hari kerja (06.00-14.00)' then 'Visite hari kerja 06.00–14.00'
        when 'visite hari kerja (diatas 14.00)' then 'Visite hari kerja setelah 14.00'
        when 'visite hari libur' then 'Visite hari libur'
        when 'tidak visite' then 'Tidak visite'
        when 'divisitekan spesialis lain' then 'Divisitekan spesialis lain' end category,
      rr.review_status in ('classified','not_required') as approved
    from records r join aureka_quality.quality_record_responses rr on rr.record_id=r.id
    join aureka_quality.indicator_profiles ip on ip.id=rr.indicator_id and ip.room_id=r.room_id and ip.profile_year=p_year
    where ip.status='published' and ip.is_active and lower(ip.title)='kepatuhan jam visite dokter spesialis'
  ), visits as (
    select id,min(category) category from visit_input
    group by id having bool_and(coalesce(approved,false)) and bool_and(category is not null) and count(distinct category)=1
  ), parsed as (
    select id,
      case when discharge_raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_catalog.pg_input_is_valid(left(discharge_raw,10),'date')
        then left(discharge_raw,10)::date end as source_date,
      case when discharge_raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}'
        and substring(discharge_raw,12,5)<>'00:00'
        then case when discharge_raw ~ '(Z|[+-][0-9]{2}:[0-9]{2})$' and pg_catalog.pg_input_is_valid(discharge_raw,'timestamp with time zone')
          then discharge_raw::timestamptz at time zone 'Asia/Pontianak'
          when discharge_raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?$'
            and pg_catalog.pg_input_is_valid(discharge_raw,'timestamp without time zone') then discharge_raw::timestamp end
      end as recorded_time
    from records where discharge_raw is not null
  ), discharges as (
    select id,coalesce(recorded_time::date,source_date) discharge_day,extract(hour from recorded_time)::int discharge_hour from parsed
  ), attribution_candidates as (
    select a.record_id,a.staff_id from aureka_quality.quality_record_staff_attributions a join records r on r.id=a.record_id
    where v_named and lower(btrim(a.field_key)) in ('dpjp','dokter penanggung jawab pasien')
    union
    select a.record_id,a.staff_id from aureka_quality.historical_dpjp_for_scope(p_year,p_room) a join records r on r.id=a.record_id
    where v_named
  ), attribution as (
    select record_id,min(staff_id::text) staff_id from attribution_candidates group by record_id having count(distinct staff_id)=1
  ), doctor_summary as (
    select d.id,d.display_name,count(*) filter(where v.id is not null) as visite_n,
      count(*) filter(where x.discharge_day is not null) as discharge_n,
      count(*) filter(where x.discharge_hour is not null) as clock_n,
      count(*) filter(where v.category='Visite hari kerja 06.00–14.00') as visit_regular,
      count(*) filter(where v.category='Visite hari kerja setelah 14.00') as visit_late
    from attribution a join aureka_quality.staff_directory d on d.id::text=a.staff_id
    left join visits v on v.id=a.record_id left join discharges x on x.id=a.record_id
    group by d.id,d.display_name
    having count(*) filter(where v.id is not null)>=5 or count(*) filter(where x.discharge_day is not null)>=5
  )
  select jsonb_build_object(
    'allowed',true,'year',p_year,'scope_room_id',p_room,'includes_ready',p_include_ready is true,'named_allowed',v_named,
    'records',(select count(*) from records),'ready_records',(select count(*) from records where status='ready'),
    'visit_source_records',(select count(distinct id) from visit_input),'visit_classified',(select count(*) from visits),
    'discharge_source_records',(select count(*) from discharges),'discharge_dated',(select count(*) from discharges where discharge_day is not null),
    'discharge_timed',(select count(*) from discharges where discharge_hour is not null),
    'attributed_records',case when v_named then (select count(*) from attribution) else null end,
    'visit_categories',coalesce((select jsonb_agg(jsonb_build_object('label',category,'count',n) order by category) from (select category,count(*) n from visits group by category) t),'[]'::jsonb),
    'discharge_days',coalesce((select jsonb_agg(jsonb_build_object('day',weekday_no,'count',n) order by weekday_no) from (select extract(isodow from discharge_day)::int as weekday_no,count(*) n from discharges where discharge_day is not null group by 1) t),'[]'::jsonb),
    'discharge_hours',coalesce((select jsonb_agg(jsonb_build_object('hour',hour_no,'count',n) order by hour_no) from (select discharge_hour as hour_no,count(*) n from discharges where discharge_hour is not null group by 1) t),'[]'::jsonb),
    'doctors',coalesce((select jsonb_agg(jsonb_build_object('staff_id',id,'name',display_name,
      'visite_n',case when visite_n>=5 then visite_n end,'discharge_n',case when discharge_n>=5 then discharge_n end,
      'clock_n',case when clock_n>=5 then clock_n end,'visit_regular',case when visite_n>=5 then visit_regular end,
      'visit_late',case when visite_n>=5 then visit_late end) order by display_name) from doctor_summary),'[]'::jsonb)
  ) into v_result;
  return v_result;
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
split_codes as (
 select distinct d.id,d.icd10_code code,coalesce(d.icd10_title,d.icd10_code) diagnosis
 from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id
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
  'diagnosis_available', (select count(distinct d.id)::integer from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id),
  'diagnosis_missing', (select count(*)::integer from calculated)-(select count(distinct d.id)::integer from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id),
  'icd10_coded', (select count(distinct id)::integer from split_codes),
  'diagnosis_uncoded', (select count(distinct d.id)::integer from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id)-(select count(distinct id)::integer from split_codes),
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
create or replace function public.aureka_nara_icd10_review_queue(p_year integer default null,p_room bigint default null,p_limit integer default 100)
returns table(diagnosis text,patient_count bigint,mapping_status text,icd10_code text,icd10_title text,validation_reference text)
language plpgsql security definer set search_path='' as $f$
declare v_year integer:=coalesce(p_year,extract(year from now() at time zone 'Asia/Pontianak')::int); v_role text:=aureka_system.current_role_code(); v_rows integer;
begin
 if auth.uid() is null or coalesce(v_role,'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) or v_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Antrian koding hanya tersedia bagi akun berwenang.' using errcode='42501';end if;
 return query
 with all_terms as (
  select d.patient_index_id pid,d.diagnosis_key k,d.term label from aureka_quality.historical_diagnosis_items d
  where d.profile_year=v_year and d.patient_index_id is not null and not d.review_required and (p_room is null or d.room_id=p_room) and aureka_system.has_quality_room_access(d.room_id)
  union
  select p.patient_id,aureka_quality.nara_normalize_diagnosis(t.term),t.term from aureka_quality.patient_index p
  join public.master_rooms m on m.name=p.unit_terakhir cross join lateral aureka_quality.expand_clinical_diagnoses(p.diagnosis_terakhir) t
  where p.last_seen>=make_date(v_year,1,1) and p.last_seen<make_date(v_year+1,1,1) and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id)
  and not t.review_required and lower(btrim(t.term)) is distinct from lower(btrim(p.nama_pasien))
 ), grouped as (
  select k,min(label) label,count(distinct pid) n from all_terms
  where length(label) between 2 and 80 and label !~ '[0-9]{6,}' and label !~* '(NIK|NO[. ]*RM|NOMOR REKAM MEDIS|MRN|TELP|TELEPON|EMAIL)[[:space:]:#=-]'
  group by k having count(distinct pid)>=5
 )
 select upper(g.label),g.n,coalesce(d.mapping_status,'unmapped'),d.icd10_code,d.icd10_title,d.validation_reference
 from grouped g left join aureka_quality.nara_icd10_dictionary d on d.diagnosis_key=g.k
 where coalesce(d.mapping_status,'unmapped')<>'validated' order by g.n desc,g.label limit greatest(1,least(coalesce(p_limit,100),200));
 get diagnostics v_rows=row_count;
 insert into aureka_quality.nara_clinical_access_audit(user_id,role_code,data_year,room_scope,source_basis,patient_count,episode_count,diagnosis_group_count,suppressed_group_count)
 values(auth.uid(),v_role,v_year,p_room,'episode_records',0,0,v_rows,0);
end;
$f$;
revoke all on function public.aureka_nara_icd10_review_queue(integer,bigint,integer) from public,anon;
grant execute on function public.aureka_nara_icd10_review_queue(integer,bigint,integer) to authenticated;
