CREATE OR REPLACE FUNCTION public.aureka_staff_cross_module_profile(p_staff_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := aureka_system.current_role_code();
  v_staff aureka_quality.staff_directory%rowtype;
  v_can_manage boolean;
  v_can_read_performance boolean;
  v_can_read_named_survey boolean;
  v_assignments jsonb := '[]'::jsonb;
  v_performance jsonb := '[]'::jsonb;
  v_incidents jsonb := '[]'::jsonb;
  v_culture jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or v_role is null or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('hr.read.directory'),false) then raise exception 'Akses profil tenaga kerja ditolak.' using errcode='42501'; end if;
  select * into v_staff from aureka_quality.staff_directory where id=p_staff_id;
  if not found then raise exception 'Tenaga kerja tidak ditemukan.' using errcode='P0002'; end if;

  v_can_manage := v_role in ('ADMIN','PMKP','MANAGEMENT','KABID');
  if not v_can_manage and not exists(
    select 1 from aureka_quality.staff_team_assignments a
    where a.staff_id=p_staff_id and a.assignment_status='active'
      and aureka_system.has_quality_room_access(a.room_id)
  ) then
    raise exception 'Profil tenaga kerja berada di luar ruang lingkup akses akun.' using errcode='42501';
  end if;

  v_can_read_performance := v_role in ('ADMIN','PMKP','MANAGEMENT','KABID')
    or coalesce(public.aureka_has_permission('hr.read.performance'),false);
  v_can_read_named_survey := v_role in ('ADMIN','PMKP','MANAGEMENT');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'room_id',a.room_id,'room_name',mr.name,'assignment_status',a.assignment_status,
    'assigned_at',a.assigned_at,'released_at',a.released_at,'is_locked',a.is_locked
  ) order by a.assigned_at desc),'[]'::jsonb)
  into v_assignments
  from aureka_quality.staff_team_assignments a
  left join public.master_rooms mr on mr.id=a.room_id
  where a.staff_id=p_staff_id and aureka_system.has_quality_room_access(a.room_id);

  if v_can_read_performance then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',e.id,'evaluation_type',e.evaluation_type,'status',e.status,
      'period_start',e.period_start,'period_end',e.period_end,
      'summary',e.summary_json,'review_note',e.review_note,'validated_at',e.validated_at,
      'room_name',mr.name
    ) order by e.created_at desc),'[]'::jsonb)
    into v_performance
    from aureka_quality.oppe_fppe_evaluations e
    left join public.master_rooms mr on mr.id=e.room_id
    where e.staff_id=p_staff_id and aureka_system.has_quality_room_access(e.room_id);
  end if;

  if v_can_manage then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',i.id,'incident_code',i.incident_code,'incident_date',i.incident_date,
      'unit_name',i.unit_name,'incident_type',i.incident_type,'status',i.status
    ) order by i.incident_date desc,i.created_at desc),'[]'::jsonb)
    into v_incidents
    from aureka_quality.staff_entity_attributions a
    join aureka_patient_safety.incidents i on i.id=a.entity_id
    where a.staff_id=p_staff_id and a.entity_type in ('incident','patient_safety_incident')
      and aureka_system.has_quality_room_access(i.room_id);
  end if;

  if v_can_read_named_survey then
    select coalesce(jsonb_agg(jsonb_build_object(
      'survey_period',s.survey_period,'unit_name',s.unit_name,'submitted_at',s.submitted_at,
      'response_count',s.response_count
    ) order by s.submitted_at desc),'[]'::jsonb)
    into v_culture
    from (
      select cr.survey_period,mr.name as unit_name,max(cr.submitted_at) as submitted_at,count(*)::integer as response_count
      from aureka_patient_safety.culture_responses cr
      left join public.master_rooms mr on mr.id=cr.respondent_room_id
      where cr.respondent_person_id=p_staff_id and cr.identity_mode='named' and aureka_system.has_quality_room_access(cr.respondent_room_id)
      group by cr.survey_period,mr.name
    ) s;
  end if;

  return jsonb_build_object(
    'staff',jsonb_build_object('id',v_staff.id,'employee_code',v_staff.employee_code,
      'display_name',v_staff.display_name,'profession_group',v_staff.profession_group,
      'position_title',v_staff.position_title,'source_unit',v_staff.source_unit,
      'directory_status',v_staff.directory_status),
    'assignments',v_assignments,
    'performance',v_performance,
    'incidents',v_incidents,
    'named_culture_history',v_culture,
    'permissions',jsonb_build_object(
      'performance',v_can_read_performance,'incidents',v_can_manage,'named_culture_history',v_can_read_named_survey
    )
  );
end;
$function$;
revoke all on function public.aureka_staff_cross_module_profile(uuid) from public,anon;
grant execute on function public.aureka_staff_cross_module_profile(uuid) to authenticated;
create or replace function public.aureka_staff_learning_evidence(p_staff_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('hr.read.directory'),false)
 or not coalesce(public.aureka_has_permission('hr.read.performance'),false)
 or (coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') and not exists(
 select 1 from aureka_quality.staff_team_assignments a where a.staff_id=p_staff_id and a.assignment_status='active' and aureka_system.has_quality_room_access(a.room_id)))
 then raise exception 'Akses bukti pembelajaran ditolak.' using errcode='42501';end if;
 with participants as materialized(
 select p.id participant_id,e.id event_id,e.title,e.event_type,e.room_id,e.start_at,e.end_at
 from aureka_system.education_participants p join aureka_system.education_events e on e.id=p.event_id
 where p.staff_id=p_staff_id and aureka_system.can_access_room_or_global(e.room_id)
 and (p.room_id is null or aureka_system.has_quality_room_access(p.room_id))
 ), page as materialized(
 select * from participants order by start_at desc nulls last,participant_id limit 100
 ), evidence as (
 select p.*,
 (select count(*) from aureka_system.education_assessments a where a.event_id=p.event_id and a.participant_id=p.participant_id) assessments,
 (select count(*) from aureka_system.education_assessments a where a.event_id=p.event_id and a.participant_id=p.participant_id and a.passed is true) passed_assessments,
 (select count(*) from aureka_system.education_assessments a where a.event_id=p.event_id and a.participant_id=p.participant_id and a.passed is false) not_passed_assessments,
 (select count(*) from aureka_quality.oppe_fppe_evaluations v where v.staff_id=p_staff_id and v.status='validated' and v.validated_at is not null
 and p.end_at is not null and v.period_start>(p.end_at at time zone 'Asia/Pontianak')::date
 and v.period_start<=(p.end_at at time zone 'Asia/Pontianak')::date+180
 and aureka_system.has_quality_room_access(v.room_id) and (p.room_id is null or v.room_id=p.room_id)
 and v.evaluation_type='oppe') later_oppe,
 (select count(*) from aureka_quality.oppe_fppe_evaluations v where v.staff_id=p_staff_id and v.status='validated' and v.validated_at is not null
 and p.end_at is not null and v.period_start>(p.end_at at time zone 'Asia/Pontianak')::date
 and v.period_start<=(p.end_at at time zone 'Asia/Pontianak')::date+180
 and aureka_system.has_quality_room_access(v.room_id) and (p.room_id is null or v.room_id=p.room_id)
 and v.evaluation_type='fppe') later_fppe
 from page p
 )
 select jsonb_build_object('staff_id',p_staff_id,'basis','recorded_assessment_temporal_followup_v1','window_days',180,'total',(select count(*) from participants),'rows',
 coalesce((select jsonb_agg(to_jsonb(evidence) order by start_at desc nulls last,participant_id) from evidence),'[]'::jsonb)) into v_result;
 return v_result;
end;$$;
revoke all on function public.aureka_staff_learning_evidence(uuid) from public,anon;
grant execute on function public.aureka_staff_learning_evidence(uuid) to authenticated;
comment on function public.aureka_staff_learning_evidence(uuid) is 'RLS-invoker staff learning assessment counts and temporal subsequent validated performance evaluation counts within 180 days. No causal inference, competence decision, automatic linkage or scoring.';
do $test$ begin
 begin perform public.aureka_staff_cross_module_profile('00000000-0000-0000-0000-000000000000');raise exception 'Unauthorized profile accepted';exception when insufficient_privilege then null;end;
 begin perform public.aureka_staff_learning_evidence('00000000-0000-0000-0000-000000000000');raise exception 'Unauthorized learning evidence accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.aureka_staff_learning_evidence(uuid)','EXECUTE') or has_function_privilege('anon','public.aureka_staff_cross_module_profile(uuid)','EXECUTE') then raise exception 'Unexpected anon grant';end if;
end;$test$;

