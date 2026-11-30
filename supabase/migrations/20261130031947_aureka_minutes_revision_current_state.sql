CREATE OR REPLACE FUNCTION public.aureka_minutes_workspace(p_meeting_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m record; v jsonb;
begin
 if not aureka_system.minutes_access(p_meeting_id) then raise exception 'Akses notulen ditolak.' using errcode='42501';end if;
 select id,summary,decisions_json,finalized_at,updated_at into m from aureka_system.pmkp_meeting_minutes where meeting_id=p_meeting_id;
 with acts as materialized(select a.id,a.title,a.status from aureka_governance.actions a join aureka_governance.action_source_links l on l.action_id=a.id and l.source_kind='meeting' and l.source_id=p_meeting_id and l.unlinked_at is null where aureka_system.can_access_room_or_global(a.assigned_room_id)),
 revisions as(select r.id,r.revision_no,r.summary,r.decisions_json,r.finalized_at,coalesce(r.finalized_at=m.finalized_at,false) current_final,
 coalesce((select jsonb_agg(jsonb_build_object('decision_no',l.decision_no,'action_id',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.id end,'title',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.title end,'status',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.status end,'active',exists(select 1 from acts t where t.id=a.id)) order by l.decision_no) from aureka_system.pmkp_minutes_decision_links l join aureka_governance.actions a on a.id=l.action_id where l.revision_id=r.id),'[]'::jsonb) links
 from aureka_system.pmkp_minutes_revisions r where r.meeting_id=p_meeting_id order by r.revision_no desc limit 30)
 select jsonb_build_object('meeting_id',p_meeting_id,'minutes',case when m.id is null then null else to_jsonb(m) end,'revisions',coalesce((select jsonb_agg(to_jsonb(r) order by r.revision_no desc) from revisions r),'[]'::jsonb),'actions',coalesce((select jsonb_agg(to_jsonb(a) order by a.title,a.id) from (select * from acts where status<>'dibatalkan' order by title,id limit 100) a),'[]'::jsonb)) into v;
 return v;
end;$function$;
