CREATE OR REPLACE FUNCTION public.aureka_patient_cross_module_history(p_no_rm text, p_room bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rm text; v_patient uuid; v_role text:=aureka_system.current_role_code();
  v_clinical boolean:=coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false);
  v_safety boolean:=coalesce(public.aureka_has_permission('incident.read'),false) and aureka_patient_safety.can_manage_workflow();
  v_cost boolean:=p_room is null and v_role in ('ADMIN','PMKP') and coalesce(public.aureka_has_permission('realcost.read.detail'),false) and coalesce(public.aureka_has_permission('realcost.read.aggregate'),false);
  v_episodes jsonb:='[]'; v_incidents jsonb:='[]'; v_pathways jsonb:='[]'; v_reviews jsonb:='[]'; v_costs jsonb:='[]';
begin
  if auth.uid() is null or v_role is null or not coalesce(aureka_system.password_rotation_complete(),false)
    or not coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
    or not coalesce(public.aureka_has_permission('patient.read.quality_profile'),false)
    or (p_room is not null and not aureka_system.has_quality_room_access(p_room))
  then raise exception 'Akses profil longitudinal ditolak.' using errcode='42501'; end if;
  -- Accept canonical MRN only; reject arbitrary free text rather than stripping letters.
  if p_no_rm is null or p_no_rm !~ '^([0-9]{2}-[0-9]{2}-[0-9]{2}|[0-9]{7,12})$'
  then raise exception 'Nomor rekam medis tidak sesuai format indeks.' using errcode='22023'; end if;
  v_rm:=p_no_rm;
  select i.patient_id into v_patient from aureka_quality.patient_index i where i.no_rm=v_rm;
  -- Absence of an accessible source is indistinguishable from an unknown patient.
  if v_patient is not null and not exists(
    select 1 from aureka_quality.quality_records r
    where r.patient_index_id=v_patient and r.measurement_grain='patient_episode' and r.archived_at is null
      and r.status<>'archived' and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
  ) then v_patient:=null; end if;
  if v_patient is not null then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.record_date desc nulls last,x.created_at desc,x.id),'[]') into v_episodes
    from (
      select r.id,r.record_date,r.profile_year,m.name unit,r.status,r.review_required,r.validated_at,r.created_at,
        case when v_clinical then (select e.episode_id from aureka_quality.historical_verified_evidence e where e.id=r.id) end local_episode_id,
        case when v_clinical then coalesce((select jsonb_agg(jsonb_build_object('term',d.term,'code',d.icd10_code,'title',d.icd10_title,'status',d.coding_status) order by d.diagnosis_key) from aureka_quality.historical_diagnosis_items d where d.id=r.id),'[]'::jsonb) else '[]'::jsonb end diagnosis_items,
        case when v_clinical then r.validation_note else null end validation_note,
        case when v_clinical then coalesce((
          select jsonb_agg(jsonb_build_object('code',iv.key,'title',ip.title,'category',ip.category,
            'answer',iv.value->>'answer','review_required',coalesce(iv.value->>'review_required'='true',false)) order by ip.category,ip.title)
          from jsonb_each(case when jsonb_typeof(r.core_data->'indicator_values')='object' then r.core_data->'indicator_values' else '{}'::jsonb end) iv
          join aureka_quality.indicator_profiles ip on ip.code=iv.key and ip.profile_year=r.profile_year and ip.room_id=r.room_id
        ),'[]') else '[]'::jsonb end indicators
      from aureka_quality.quality_records r left join public.master_rooms m on m.id=r.room_id
      where r.patient_index_id=v_patient and r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived'
        and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
      order by r.record_date desc nulls last,r.created_at desc,r.id limit 100
    ) x;
    if v_safety then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.incident_date desc,x.id),'[]') into v_incidents
      from (select i.id,i.incident_code,i.incident_date,i.unit_name,i.incident_type,i.status,
        case when coalesce(public.aureka_has_permission('incident.read.investigation_detail'),false) then i.summary else null end summary
        from aureka_patient_safety.incidents i where i.patient_index_id=v_patient
          and (p_room is null or i.room_id=p_room) and aureka_system.has_quality_room_access(i.room_id)
        order by i.incident_date desc,i.id limit 100) x;
    end if;
    if v_clinical then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.admission_date desc nulls last,x.id),'[]') into v_pathways
      from (select a.id,a.template_code,a.template_name,a.template_version,a.admission_date,a.discharge_date,a.status,m.name unit,a.validated_at,a.source_quality_record_id
        from aureka_quality.clinical_pathway_audits a left join public.master_rooms m on m.id=a.room_id
        where a.patient_index_id=v_patient and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
        order by a.admission_date desc nulls last,a.id limit 100) x;
      select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]') into v_reviews
      from (select a.id,a.audit_type,a.review_period,a.status,m.name unit,a.validated_at,a.created_at,a.source_record_id
        from aureka_quality.clinical_death_audits a left join public.master_rooms m on m.id=a.room_id
        where a.patient_index_id=v_patient and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
        order by a.created_at desc,a.id limit 100) x;
    end if;
    -- Realcost has no verified unit identifier. Only privileged global views may
    -- see candidates, and only by strict normalized MRN (not a verified episode link).
    if v_cost and v_clinical then
      select coalesce(jsonb_agg(to_jsonb(x) order by x.discharge_date desc,x.id),'[]') into v_costs
      from (select e.id,e.admission_date,e.discharge_date,e.inacbg_code,e.class_code,e.los,e.tarif_rs,e.tariff_inacbg,
        'mrn_candidate'::text link_state
        from aureka_quality.realcost_episodes e join aureka_quality.realcost_imports i on i.id=e.import_id and i.status='completed'
        join aureka_quality.realcost_patient_identity ri on ri.episode_id=e.id
        where case when trim(ri.medical_record_number) ~ '^[0-9][0-9 .-]{0,20}$' then aureka_quality.normalize_no_rm(ri.medical_record_number) end=v_rm
        order by e.discharge_date desc,e.id limit 100) x;
    end if;
  end if;
  return jsonb_build_object('episodes',v_episodes,'incidents',v_incidents,'incidents_visible',v_safety,
    'pathways',v_pathways,'clinical_reviews',v_reviews,'clinical_visible',v_clinical,
    'realcost_candidates',v_costs,'realcost_visible',v_cost and v_clinical,'room_id',p_room,'limit',100);
end;
$function$
;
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
   aureka_quality.history_iso_day(coalesce(nullif(btrim(r.core_data->'form_fields'->>'Tanggal Lahir'),''),nullif(btrim(r.core_data->'form_data'->>'Tanggal Lahir'),''))) dob
   from aureka_quality.quality_records r
  where r.profile_year=p_year and r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
 ), items as materialized (
  select d.* from aureka_quality.historical_diagnosis_items d join records r on r.id=d.id
 ), evidence as materialized (
  select e.id,e.episode_id,e.admission_day,e.discharge_day from aureka_quality.historical_verified_evidence e join records r on r.id=e.id where e.episode_id is not null
 ), age_data as (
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
$function$
;
CREATE OR REPLACE FUNCTION aureka_quality.historical_dpjp_for_scope(p_year integer, p_room bigint)
 RETURNS TABLE(record_id uuid, staff_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select e.id,e.historical_staff_id from aureka_quality.historical_verified_evidence e
 where auth.uid() is not null and coalesce(aureka_system.password_rotation_complete(),false) and coalesce(public.aureka_has_permission('hr.read.performance'),false)
 and coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 and coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 and coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
 and e.profile_year=p_year and (p_room is null or e.room_id=p_room) and aureka_system.has_quality_room_access(e.room_id) and e.historical_staff_id is not null
$function$
;
