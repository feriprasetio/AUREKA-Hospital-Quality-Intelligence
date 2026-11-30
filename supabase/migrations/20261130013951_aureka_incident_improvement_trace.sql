
create or replace function public.aureka_incident_improvement_trace(p_incident_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_inc aureka_patient_safety.incidents%rowtype; v_result jsonb; v_today date:=(now() at time zone 'Asia/Pontianak')::date; v_end date; v_recurrence jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('incident.read'),false)
 or not coalesce(public.aureka_has_permission('incident.read.investigation_detail'),false)
 or not coalesce(public.aureka_has_permission('risk.read'),false)
 or not coalesce(aureka_patient_safety.can_manage_workflow(),false)
 then raise exception 'Akses jejak perbaikan insiden ditolak.' using errcode='42501';end if;
 select * into v_inc from aureka_patient_safety.incidents i where i.id=p_incident_id and aureka_system.can_access_room_or_global(i.room_id);
 if not found then raise exception 'Insiden tidak tersedia pada cakupan akun.' using errcode='42501';end if;
 v_end:=least(v_inc.incident_date+90,v_today);
 if v_inc.status<>'draft' and v_inc.room_id is not null and nullif(btrim(v_inc.incident_type),'') is not null and v_inc.incident_date<=v_today then
  select jsonb_build_object('window_days',90,'observed_days',v_end-v_inc.incident_date,'window_complete',v_end=v_inc.incident_date+90,'similar_reports',count(*))
  into v_recurrence from aureka_patient_safety.incidents i
  where i.id<>v_inc.id and i.room_id=v_inc.room_id and lower(btrim(i.incident_type))=lower(btrim(v_inc.incident_type))
    and i.status in ('submitted','under_review','investigation','closed') and i.incident_date>v_inc.incident_date and i.incident_date<=v_end;
 end if;
 with investigations as materialized (
 select i.id,i.status from aureka_patient_safety.investigations i where i.incident_id=v_inc.id
 ), fmea as materialized (
 select f.id,f.status,f.risk_register_id from aureka_risk.fmea_analyses f
 left join aureka_risk.risk_register r on r.id=f.risk_register_id
 where f.source_incident_id=v_inc.id and f.analysis_type='reactive'
 and (f.risk_register_id is null or (r.id is not null and aureka_system.can_access_room_or_global(r.unit_id)))
 ), risks as materialized (
 select distinct r.id from fmea f join aureka_risk.risk_register r on r.id=f.risk_register_id
 where aureka_system.can_access_room_or_global(r.unit_id)
 ), plans as materialized (
 select distinct m.id from risks r join aureka_risk.mitigation_plan_risks pr on pr.risk_id=r.id
 join aureka_risk.mitigation_plans m on m.id=pr.plan_id
 where aureka_system.can_access_room_or_global(m.owner_room_id)
 ), sources as (
 select 'incident'::text kind,v_inc.id id union all select 'investigation',id from investigations
 union all select 'fmea',id from fmea union all select 'risk',id from risks union all select 'mitigation',id from plans
 ), linked as materialized (
 select distinct a.id,a.status from sources s join aureka_governance.action_source_links l on l.source_kind=s.kind and l.source_id=s.id and l.unlinked_at is null
 join aureka_governance.actions a on a.id=l.action_id where aureka_system.can_access_room_or_global(a.assigned_room_id)
 ), evaluated as (
 select a.*,e.result,e.decision,e.evaluated_at from linked a left join lateral(
 select x.result,x.decision,x.evaluated_at from aureka_governance.action_evaluations x where x.action_id=a.id order by x.evaluated_at desc,x.id desc limit 1
 ) e on true
 )
 select jsonb_build_object('incident_id',v_inc.id,'basis','explicit_incident_improvement_trace_v1','status',v_inc.status,
 'investigations',(select count(*) from investigations),'investigations_closed',(select count(*) from investigations where status='closed'),
 'reactive_fmea',(select count(*) from fmea),'risks',(select count(*) from risks),'mitigation_plans',(select count(*) from plans),
 'actions',(select count(*) from linked),'actions_evaluated',(select count(*) from evaluated where evaluated_at is not null),
 'actions_verified_effective',(select count(*) from evaluated where status='terverifikasi' and result='efektif' and decision='ditutup'),
 'similar_reports',v_recurrence) into v_result;
 return v_result;
end;$$;
revoke all on function public.aureka_incident_improvement_trace(uuid) from public,anon;
grant execute on function public.aureka_incident_improvement_trace(uuid) to authenticated;
comment on function public.aureka_incident_improvement_trace(uuid) is 'Exact stored source paths; distinct RTL; non-draft same-unit/type temporal signal is not recurrence adjudication or proof of control effectiveness. Restricted to authorized ADMIN/PMKP.';
do $test$ begin
 begin perform public.aureka_incident_improvement_trace('00000000-0000-0000-0000-000000000000');raise exception 'Unauthorized trace accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.aureka_incident_improvement_trace(uuid)','EXECUTE') then raise exception 'Unexpected anon grant';end if;
end;$test$;

