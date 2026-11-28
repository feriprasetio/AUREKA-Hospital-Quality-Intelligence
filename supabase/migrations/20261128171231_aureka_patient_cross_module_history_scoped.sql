-- Scoped Patient 360. Use the canonical patient key, never join clinical records by name.
create or replace function public.aureka_patient_cross_module_history(p_no_rm text,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$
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
$f$;
revoke all on function public.aureka_patient_cross_module_history(text,bigint) from public,anon;
grant execute on function public.aureka_patient_cross_module_history(text,bigint) to authenticated;
-- Keep existing clients compatible while enforcing the same authorization.
create or replace function public.aureka_patient_linked_history(p_no_rm text)
returns jsonb language sql stable security invoker set search_path=''
as $f$
  select public.aureka_patient_cross_module_history(p_no_rm,null::bigint)
$f$;
revoke all on function public.aureka_patient_linked_history(text) from public,anon;
grant execute on function public.aureka_patient_linked_history(text) to authenticated;
