
-- Diagnostic only; never changes the decision of a domain owner or auto-closes an RTL.
create or replace function public.aureka_action_closure_evidence(p_action_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a record; e record; v_total bigint;v_visible bigint;v_inactive bigint;v_flags jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false)
 then raise exception 'Akses bukti RTL ditolak.' using errcode='42501';end if;
 select x.* into a from aureka_governance.actions x where x.id=p_action_id and aureka_system.can_access_room_or_global(x.assigned_room_id);
 if not found then raise exception 'RTL tidak tersedia pada cakupan.' using errcode='42501';end if;
 select count(*),count(c.source_id),count(c.source_id) filter(where lower(coalesce(c.source_status,'')) in ('archived','dibatalkan','cancelled','canceled','withdrawn','revoked','inactive'))
 into v_total,v_visible,v_inactive
 from aureka_governance.action_source_links l
 left join lateral (select s.source_id,s.source_status from aureka_governance.improvement_source_catalog(l.source_kind) s where s.source_id=l.source_id) c on true
 where l.action_id=p_action_id and l.unlinked_at is null;
 select x.result,x.decision,x.evaluated_at,nullif(btrim(x.evidence_url),'') is not null has_evidence into e
 from aureka_governance.action_evaluations x where x.action_id=p_action_id order by x.evaluated_at desc,x.id desc limit 1;
 v_flags:=jsonb_build_object('plan',nullif(btrim(a.cycle_plan),'') is not null,'do',nullif(btrim(a.cycle_do),'') is not null,
 'study_check',nullif(btrim(a.cycle_study_check),'') is not null,'act',nullif(btrim(a.cycle_act),'') is not null);
 return jsonb_build_object('action_id',p_action_id,'status',a.status,'method',a.improvement_method,
 'sources_total',v_total,'sources_visible',v_visible,'sources_inactive',v_inactive,'sources_unavailable',v_total-v_visible,
 'expected_output',nullif(btrim(a.expected_output),'') is not null,'action_evidence',nullif(btrim(a.evidence_url),'') is not null,
 'cycle',v_flags,'evaluation',case when e.evaluated_at is null then null else jsonb_build_object('result',e.result,'decision',e.decision,'evaluated_at',e.evaluated_at,'has_evidence',e.has_evidence) end,
 'closure_review_required',coalesce(a.status='terverifikasi' and (e.evaluated_at is null or e.decision is distinct from 'ditutup' or e.result is distinct from 'efektif' or v_total=0 or v_visible<>v_total or v_inactive>0 or nullif(btrim(a.expected_output),'') is null or not (coalesce(e.has_evidence,false) or nullif(btrim(a.evidence_url),'') is not null) or v_flags<>'{"plan":true,"do":true,"study_check":true,"act":true}'::jsonb),false));
end;
$$;
revoke all on function public.aureka_action_closure_evidence(uuid) from public,anon;
grant execute on function public.aureka_action_closure_evidence(uuid) to authenticated;
comment on function public.aureka_action_closure_evidence(uuid) is 'Operational evidence completeness check; missing source may mean inaccessible. No automatic change to action status or effectiveness.';

