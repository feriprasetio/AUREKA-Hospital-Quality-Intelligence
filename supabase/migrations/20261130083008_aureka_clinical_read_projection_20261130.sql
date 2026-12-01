SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
CREATE OR REPLACE VIEW aureka_quality.historical_diagnosis_items WITH (security_invoker=true) AS
 WITH doc AS (
         SELECT r.id,
            r.room_id,
            r.profile_year,
            r.patient_index_id,
            r.status,
            x.document
           FROM aureka_quality.quality_records r
             CROSS JOIN LATERAL jsonb_to_record(CASE WHEN jsonb_typeof(r.core_data)='object' THEN r.core_data ELSE '{}'::jsonb END) c(diagnosis text,form_fields jsonb,form_data jsonb)
             CROSS JOIN LATERAL jsonb_to_record(CASE WHEN jsonb_typeof(r.subject_json)='object' THEN r.subject_json ELSE '{}'::jsonb END) sj(diagnosis text)
             CROSS JOIN LATERAL jsonb_to_record(CASE WHEN jsonb_typeof(c.form_fields)='object' THEN c.form_fields ELSE '{}'::jsonb END) ff("Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
             CROSS JOIN LATERAL jsonb_to_record(CASE WHEN jsonb_typeof(c.form_data)='object' THEN c.form_data ELSE '{}'::jsonb END) fd("Diagnosa Tegak" text,"Diagnosa IGD" text,"Diagnosa Primer" text,"Diagnosa Utama" text,"Diagnosa" text,"Diagnosa Operasi" text,"Diagnosa Sekunder" text,"Diagnosis Sekunder" text,"Diagnosa Pasien" text,"Diagnosis Medis" text)
             CROSS JOIN LATERAL (
               SELECT DISTINCT btrim(u.v) AS document
               FROM unnest(ARRAY[c.diagnosis,sj.diagnosis,ff."Diagnosa Tegak",fd."Diagnosa Tegak",ff."Diagnosa IGD",fd."Diagnosa IGD",ff."Diagnosa Primer",fd."Diagnosa Primer",ff."Diagnosa Utama",fd."Diagnosa Utama",ff."Diagnosa",fd."Diagnosa",ff."Diagnosa Operasi",fd."Diagnosa Operasi",ff."Diagnosa Sekunder",fd."Diagnosa Sekunder",ff."Diagnosis Sekunder",fd."Diagnosis Sekunder",ff."Diagnosa Pasien",fd."Diagnosa Pasien",ff."Diagnosis Medis",fd."Diagnosis Medis"]) u(v)
               WHERE NULLIF(btrim(u.v),'') IS NOT NULL
             ) x
          WHERE r.measurement_grain = 'patient_episode'::text AND r.archived_at IS NULL AND r.status <> 'archived'::text
        ), split AS (
         SELECT d_1.id,
            d_1.room_id,
            d_1.profile_year,
            d_1.patient_index_id,
            d_1.status,
            t.term,
            t.review_required
           FROM doc d_1
             CROSS JOIN LATERAL aureka_quality.expand_clinical_diagnoses(d_1.document) t(term, review_required)
          WHERE NOT (EXISTS ( SELECT 1
                   FROM aureka_quality.patient_index p
                  WHERE p.patient_id = d_1.patient_index_id AND lower(btrim(p.nama_pasien)) = lower(btrim(t.term))))
        ), keys AS (
         SELECT split.id,
            split.room_id,
            split.profile_year,
            split.patient_index_id,
            split.status,
            aureka_quality.nara_normalize_diagnosis(split.term) AS diagnosis_key,
            min(split.term) AS term,
            bool_or(split.review_required) AS review_required
           FROM split
          GROUP BY split.id, split.room_id, split.profile_year, split.patient_index_id, split.status, (aureka_quality.nara_normalize_diagnosis(split.term))
        )
 SELECT k.id,
    k.room_id,
    k.profile_year,
    k.patient_index_id,
    k.status,
    k.diagnosis_key,
    k.term,
    k.review_required,
        CASE
            WHEN NOT k.review_required AND (d.mapping_status = ANY (ARRAY['validated'::text, 'proposed'::text])) AND d.icd10_code ~ '^[A-Z][0-9]{2}(\.[0-9])?$'::text THEN d.icd10_code
            ELSE NULL::text
        END AS icd10_code,
        CASE
            WHEN NOT k.review_required AND (d.mapping_status = ANY (ARRAY['validated'::text, 'proposed'::text])) THEN d.icd10_title
            ELSE NULL::text
        END AS icd10_title,
        CASE
            WHEN k.review_required THEN 'context_review'::text
            ELSE COALESCE(d.mapping_status, 'unmapped'::text)
        END AS coding_status
   FROM keys k
     LEFT JOIN aureka_quality.nara_icd10_dictionary d ON d.diagnosis_key = k.diagnosis_key;
CREATE OR REPLACE FUNCTION public.aureka_care_pattern_summary(p_room bigint, p_year integer, p_include_ready boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_named boolean; v_result jsonb; v_quality_rooms bigint[] := aureka_system.quality_read_room_ids();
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
      and (p_room is null or r.room_id=p_room) and r.room_id = ANY(v_quality_rooms)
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
$function$;

CREATE OR REPLACE FUNCTION public.aureka_nara_icd10_review_queue(p_year integer DEFAULT NULL::integer, p_room bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 100)
 RETURNS TABLE(diagnosis text, patient_count bigint, mapping_status text, icd10_code text, icd10_title text, validation_reference text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_year integer:=coalesce(p_year,extract(year from now() at time zone 'Asia/Pontianak')::int); v_role text:=aureka_system.current_role_code(); v_rows integer; v_quality_rooms bigint[] := aureka_system.quality_read_room_ids();
begin
 if auth.uid() is null or coalesce(v_role,'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) or v_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Antrian koding hanya tersedia bagi akun berwenang.' using errcode='42501';end if;
 return query
 with all_terms as (
  select d.patient_index_id pid,d.diagnosis_key k,d.term label from aureka_quality.historical_diagnosis_items d
  where d.profile_year=v_year and d.patient_index_id is not null and not d.review_required and (p_room is null or d.room_id=p_room) and d.room_id = ANY(v_quality_rooms)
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
$function$;

CREATE OR REPLACE FUNCTION public.aureka_operational_signals(p_year integer, p_room bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_role text := aureka_system.current_role_code();
  v_quality_rooms bigint[] := aureka_system.quality_read_room_ids();
  v_today date := (now() at time zone 'Asia/Pontianak')::date;
  v_quality boolean := coalesce(public.aureka_has_permission('quality.read.aggregate'),false);
  v_safety boolean := coalesce(public.aureka_has_permission('incident.read'),false);
  v_risk boolean := coalesce(public.aureka_has_permission('risk.read'),false);
  v_hr boolean := coalesce(public.aureka_has_permission('hr.read.performance'),false);
  v_quality_data jsonb; v_episode jsonb; v_safety_data jsonb; v_risk_data jsonb; v_program jsonb;
begin
  if auth.uid() is null or v_role is null or not coalesce(aureka_system.password_rotation_complete(),false)
    or p_year is null or p_year not between 2000 and 2100
    or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
  then raise exception 'Cakupan pemantauan tidak tersedia untuk akun ini.' using errcode='42501'; end if;
  if v_quality then
    select jsonb_build_object('records',count(*),'ready',count(*) filter(where r.status='ready'),
      'submitted_audits',(select count(*) from aureka_quality.clinical_pathway_audits c where c.status='submitted' and c.admission_date>=make_date(p_year,1,1) and c.admission_date<make_date(p_year+1,1,1) and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)),
      'submitted_reviews',(select count(*) from aureka_quality.clinical_death_audits c where c.status='submitted' and (c.created_at at time zone 'Asia/Pontianak')::date>=make_date(p_year,1,1) and (c.created_at at time zone 'Asia/Pontianak')::date<make_date(p_year+1,1,1) and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)))
    into v_quality_data from aureka_quality.quality_records r where r.profile_year=p_year and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and r.room_id = ANY(v_quality_rooms);
    with src as materialized (
      select r.id,r.patient_index_id,
      coalesce(nullif(btrim(r.core_data->>'admission_at'),''),nullif(btrim(r.subject_json->>'admission_at'),'')) a,
      coalesce(nullif(btrim(r.core_data->>'discharge_at'),''),nullif(btrim(r.subject_json->>'discharge_at'),'')) d
      from aureka_quality.quality_records r
      where r.profile_year=p_year and r.archived_at is null and r.status='validated' and r.measurement_grain='patient_episode' and (p_room is null or r.room_id=p_room) and r.room_id = ANY(v_quality_rooms)
    ), parsed as (
      select id,patient_index_id,
      case when a ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_input_is_valid(left(a,10),'date') then left(a,10)::date end admission_day,
      case when d ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_input_is_valid(left(d,10),'date') then left(d,10)::date end discharge_day
      from src
    ), grouped as (
      select patient_index_id,admission_day,discharge_day,count(*) n from parsed
      where patient_index_id is not null and admission_day is not null and discharge_day>=admission_day group by 1,2,3
    ), attribution as (
      select a.record_id,count(distinct a.staff_id) n
      from aureka_quality.quality_record_staff_attributions a join src s on s.id=a.record_id
      where v_hr and lower(btrim(a.field_key)) in ('dpjp','dokter penanggung jawab pasien') group by a.record_id
    )
    select jsonb_build_object('records',(select count(*) from src),
      'linked_patient',(select count(*) from src where patient_index_id is not null),
      'complete_dates',(select count(*) from parsed where admission_day is not null and discharge_day>=admission_day),
      'invalid_sequence',(select count(*) from parsed where discharge_day<admission_day),
      'unique_candidate_records',coalesce((select sum(n) from grouped where n=1),0),
      'duplicate_candidate_records',coalesce((select sum(n) from grouped where n>1),0),
      'dpjp_unique',case when v_hr then (select count(*) from attribution where n=1) else null end,
      'dpjp_ambiguous',case when v_hr then (select count(*) from attribution where n>1) else null end)
    into v_episode;
  end if;
  if v_safety then
    select jsonb_build_object('records',count(*),'review_over_48h',count(*) filter(where status in ('submitted','under_review') and submitted_at<now()-interval '48 hours'))
    into v_safety_data from aureka_patient_safety.incidents i
    where i.incident_date>=make_date(p_year,1,1) and i.incident_date<make_date(p_year+1,1,1)
      and (p_room is null or i.room_id=p_room)
      and (aureka_system.has_quality_room_access(i.room_id) or (i.room_id is null and p_room is null and v_role in ('ADMIN','PMKP')));
  end if;
  if v_risk then
    select jsonb_build_object('open_due',count(*) filter(where lower(r.status)='open' and r.due_date<v_today),
      'open_very_high',count(*) filter(where lower(r.status)='open' and lower(r.risk_level) in ('sangat tinggi','very high')),
      'mitigation_due',(select count(*) from aureka_risk.mitigation_plans m where m.status in ('approved','in_progress','pending_kabid','pending_director','pending_board') and m.target_date<v_today and (p_room is null or m.owner_room_id=p_room) and (aureka_system.has_quality_room_access(m.owner_room_id) or (m.owner_room_id is null and p_room is null and v_role in ('ADMIN','PMKP')))))
    into v_risk_data from aureka_risk.risk_register r
    where (p_room is null or r.unit_id=p_room)
      and (aureka_system.has_quality_room_access(r.unit_id) or (r.unit_id is null and p_room is null and v_role in ('ADMIN','PMKP')));
  end if;
  -- Existing governed action list applies actor/role authorization. Narrow it
  -- further by requested unit; no titles or descriptions leave this RPC.
  if v_role in ('ADMIN','PMKP','MANAGEMENT','DIREKTUR','DEWAN_PENGAWAS','KABID','PIC','VALIDATOR') then
    select jsonb_build_object('overdue',count(*) filter(where a->>'status' in ('terbuka','berjalan','selesai') and
        case when pg_input_is_valid(a->>'due_date','date') then (a->>'due_date')::date<v_today else false end),
      'awaiting_evaluation',count(*) filter(where a->>'status'='selesai'))
    into v_program from jsonb_array_elements(public.aureka_gov_program_list(null)->'actions') a
    where p_room is null or a->>'assigned_room_id'=p_room::text;
  end if;
  return jsonb_build_object('year',p_year,'room_id',p_room,'as_of',v_today,'scope','authorized_records_only',
    'quality',v_quality_data,'episode_integrity',v_episode,'safety',v_safety_data,'risk',v_risk_data,'program',v_program);
end;
$function$;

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
    s.id, s.room_id, s.unit_name, s.episode_date,
    coalesce(
      nullif(trim(c->>'medical_record_no'), ''),
      nullif(trim(f->>'No. Rekam Medis'), ''),
      nullif(trim(f->>'No. RM'), '')
    ) as mrn_raw,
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
diagnosis_items as materialized (select d.id,d.icd10_code,d.icd10_title from aureka_quality.historical_diagnosis_items d join calculated c on c.id=d.id where d.profile_year=p_year and d.room_id = ANY ((SELECT room_ids FROM allowed)::bigint[])),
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
