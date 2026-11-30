
create table aureka_system.pmkp_minutes_revisions(
 id uuid primary key default gen_random_uuid(),
 meeting_id uuid not null references aureka_system.pmkp_meetings(id) on delete restrict,
 minutes_id uuid not null references aureka_system.pmkp_meeting_minutes(id) on delete restrict,
 revision_no integer not null check(revision_no>0),
 summary text not null,
 discussion_json jsonb not null,
 decisions_json jsonb not null,
 action_items_json jsonb not null,
 finalized_by uuid not null references auth.users(id),
 finalized_at timestamptz not null,
 unique(meeting_id,revision_no)
);
create table aureka_system.pmkp_minutes_decision_links(
 revision_id uuid not null references aureka_system.pmkp_minutes_revisions(id) on delete restrict,
 decision_no integer not null check(decision_no>0),
 action_id uuid not null references aureka_governance.actions(id) on delete restrict,
 linked_by uuid not null references auth.users(id),
 linked_at timestamptz not null default now(),
 primary key(revision_id,decision_no)
);
alter table aureka_system.pmkp_minutes_revisions enable row level security;
alter table aureka_system.pmkp_minutes_decision_links enable row level security;
revoke all on aureka_system.pmkp_minutes_revisions,aureka_system.pmkp_minutes_decision_links from public,anon,authenticated,service_role;
revoke insert,update,delete on aureka_system.pmkp_meeting_minutes from public,anon,authenticated;
create function aureka_system.minutes_decisions_valid(p_decisions jsonb) returns boolean language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(p_decisions)='array' then jsonb_array_length(p_decisions) between 1 and 50 and not exists(select 1 from jsonb_array_elements(p_decisions) x where jsonb_typeof(x)<>'string' or length(btrim(x#>>'{}')) not between 5 and 2000) else false end
$$;
revoke all on function aureka_system.minutes_decisions_valid(jsonb) from public,anon,authenticated,service_role;
create function aureka_system.minutes_access(p_meeting_id uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null and coalesce(aureka_system.password_rotation_complete(),false) and coalesce(aureka_system.current_role_code(),'') in ('ADMIN','PMKP') and coalesce(aureka_system.can_manage_pmkp_workspace(),false) and exists(select 1 from aureka_system.pmkp_meetings m where m.id=p_meeting_id and aureka_system.can_access_room_or_global(m.room_id))
$$;
revoke all on function aureka_system.minutes_access(uuid) from public,anon,authenticated,service_role;
create function public.aureka_minutes_save(p_meeting_id uuid,p_command text,p_summary text default null,p_decisions jsonb default null,p_expected_at timestamptz default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare m aureka_system.pmkp_meeting_minutes%rowtype; r integer; v uuid;
begin
 if not aureka_system.minutes_access(p_meeting_id) then raise exception 'Akses notulen ditolak.' using errcode='42501';end if;
 perform 1 from aureka_system.pmkp_meetings where id=p_meeting_id for update;
 select * into m from aureka_system.pmkp_meeting_minutes where meeting_id=p_meeting_id for update;
 if m.updated_at is distinct from p_expected_at then raise exception 'Notulen berubah. Muat ulang sebelum menyimpan.' using errcode='22023';end if;
 if p_command='save' then
 if m.finalized_at is not null or length(btrim(coalesce(p_summary,''))) not between 5 and 16000 or not coalesce(aureka_system.minutes_decisions_valid(p_decisions),false) then raise exception 'Ringkasan dan keputusan diperlukan; notulen final terkunci.' using errcode='22023';end if;
 insert into aureka_system.pmkp_meeting_minutes(meeting_id,summary,decisions_json,created_by) values(p_meeting_id,btrim(p_summary),p_decisions,auth.uid())
 on conflict(meeting_id) do update set summary=excluded.summary,decisions_json=excluded.decisions_json,updated_at=clock_timestamp() returning id into v;
 elsif p_command='finalize' then
 if m.id is null or m.finalized_at is not null or not coalesce(aureka_system.minutes_decisions_valid(m.decisions_json),false) or length(btrim(m.summary))<5 then raise exception 'Simpan draf keputusan yang valid sebelum finalisasi.' using errcode='22023';end if;
 update aureka_system.pmkp_meeting_minutes set finalized_at=clock_timestamp(),finalized_by=auth.uid(),updated_at=clock_timestamp() where id=m.id returning * into m;
 select coalesce(max(revision_no),0)+1 into r from aureka_system.pmkp_minutes_revisions where meeting_id=p_meeting_id;
 insert into aureka_system.pmkp_minutes_revisions(meeting_id,minutes_id,revision_no,summary,discussion_json,decisions_json,action_items_json,finalized_by,finalized_at) values(m.meeting_id,m.id,r,m.summary,m.discussion_json,m.decisions_json,m.action_items_json,m.finalized_by,m.finalized_at);
 v:=m.id;
 elsif p_command='revise' then
 if m.id is null or m.finalized_at is null or not exists(select 1 from aureka_system.pmkp_minutes_revisions where minutes_id=m.id and finalized_at=m.finalized_at) then raise exception 'Notulen final dengan arsip versi diperlukan.' using errcode='22023';end if;
 update aureka_system.pmkp_meeting_minutes set finalized_at=null,finalized_by=null,updated_at=clock_timestamp() where id=m.id;
 v:=m.id;
 else raise exception 'Perintah notulen tidak valid.' using errcode='22023';end if;
 perform aureka_governance.write_audit(p_command,'meeting_minutes',v::text,jsonb_build_object('meeting_id',p_meeting_id));
 return v;
end;$$;
create function public.aureka_minutes_link_decision(p_meeting_id uuid,p_revision_id uuid,p_decision_no integer,p_action_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare r aureka_system.pmkp_minutes_revisions%rowtype; v_existing uuid;
begin
 if not aureka_system.minutes_access(p_meeting_id) then raise exception 'Akses keputusan ditolak.' using errcode='42501';end if;
 perform 1 from aureka_system.pmkp_meetings where id=p_meeting_id for update;
 select x.* into r from aureka_system.pmkp_minutes_revisions x join aureka_system.pmkp_meeting_minutes m on m.id=x.minutes_id and m.finalized_at=x.finalized_at where x.id=p_revision_id and x.meeting_id=p_meeting_id;
 if not found or p_decision_no is null or p_decision_no not between 1 and jsonb_array_length(r.decisions_json) then raise exception 'Hanya keputusan dari notulen final aktif dapat ditautkan.' using errcode='22023';end if;
 if not exists(select 1 from aureka_governance.actions a join aureka_governance.action_source_links l on l.action_id=a.id and l.source_kind='meeting' and l.source_id=p_meeting_id and l.unlinked_at is null where a.id=p_action_id and aureka_system.can_access_room_or_global(a.assigned_room_id) and a.status<>'dibatalkan') then raise exception 'RTL terkait rapat tidak tersedia.' using errcode='42501';end if;
 select action_id into v_existing from aureka_system.pmkp_minutes_decision_links where revision_id=r.id and decision_no=p_decision_no;
 if found then
 if v_existing=p_action_id then return true;end if;
 raise exception 'Keputusan telah tertaut. Koreksi melalui revisi resmi, bukan penimpaan histori.' using errcode='22023';
 end if;
 insert into aureka_system.pmkp_minutes_decision_links(revision_id,decision_no,action_id,linked_by) values(r.id,p_decision_no,p_action_id,auth.uid());
 perform aureka_governance.write_audit('link','meeting_decision',r.id::text,jsonb_build_object('decision_no',p_decision_no,'action_id',p_action_id));
 return true;
end;$$;
create function public.aureka_minutes_workspace(p_meeting_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m record; v jsonb;
begin
 if not aureka_system.minutes_access(p_meeting_id) then raise exception 'Akses notulen ditolak.' using errcode='42501';end if;
 select id,summary,decisions_json,finalized_at,updated_at into m from aureka_system.pmkp_meeting_minutes where meeting_id=p_meeting_id;
 with acts as materialized(select a.id,a.title,a.status from aureka_governance.actions a join aureka_governance.action_source_links l on l.action_id=a.id and l.source_kind='meeting' and l.source_id=p_meeting_id and l.unlinked_at is null where aureka_system.can_access_room_or_global(a.assigned_room_id)),
 revisions as(select r.id,r.revision_no,r.summary,r.decisions_json,r.finalized_at,(r.finalized_at=m.finalized_at) current_final,
 coalesce((select jsonb_agg(jsonb_build_object('decision_no',l.decision_no,'action_id',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.id end,'title',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.title end,'status',case when aureka_system.can_access_room_or_global(a.assigned_room_id) then a.status end,'active',exists(select 1 from acts t where t.id=a.id)) order by l.decision_no) from aureka_system.pmkp_minutes_decision_links l join aureka_governance.actions a on a.id=l.action_id where l.revision_id=r.id),'[]'::jsonb) links
 from aureka_system.pmkp_minutes_revisions r where r.meeting_id=p_meeting_id order by r.revision_no desc limit 30)
 select jsonb_build_object('meeting_id',p_meeting_id,'minutes',case when m.id is null then null else to_jsonb(m) end,'revisions',coalesce((select jsonb_agg(to_jsonb(r) order by r.revision_no desc) from revisions r),'[]'::jsonb),'actions',coalesce((select jsonb_agg(to_jsonb(a) order by a.title,a.id) from (select * from acts where status<>'dibatalkan' order by title,id limit 100) a),'[]'::jsonb)) into v;
 return v;
end;$$;
revoke all on function public.aureka_minutes_save(uuid,text,text,jsonb,timestamptz),public.aureka_minutes_link_decision(uuid,uuid,integer,uuid),public.aureka_minutes_workspace(uuid) from public,anon;
grant execute on function public.aureka_minutes_save(uuid,text,text,jsonb,timestamptz),public.aureka_minutes_link_decision(uuid,uuid,integer,uuid),public.aureka_minutes_workspace(uuid) to authenticated;
do $$begin
 if not aureka_system.minutes_decisions_valid('["Keputusan sintetis"]') or aureka_system.minutes_decisions_valid('[""]') or aureka_system.minutes_decisions_valid('{"x":1}') then raise exception 'Decision validation failed';end if;
 begin perform public.aureka_minutes_workspace('00000000-0000-0000-0000-000000000000');raise exception 'Unauthorized minutes';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_system.pmkp_meeting_minutes','UPDATE') or has_table_privilege('authenticated','aureka_system.pmkp_minutes_revisions','SELECT') or has_function_privilege('anon','public.aureka_minutes_workspace(uuid)','EXECUTE') then raise exception 'Unexpected grants';end if;
end;$$;

