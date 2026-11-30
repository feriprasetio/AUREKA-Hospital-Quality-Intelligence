
create table aureka_system.meeting_attendance_staff_links (
 attendance_id uuid primary key references aureka_system.pmkp_meeting_attendance(id) on delete cascade,
 staff_id uuid not null references aureka_quality.staff_directory(id) on delete restrict,
 source_digest text not null,
 linked_by uuid not null references auth.users(id),
 linked_at timestamptz not null default now()
);
alter table aureka_system.meeting_attendance_staff_links enable row level security;
revoke all on aureka_system.meeting_attendance_staff_links from public,anon,authenticated,service_role;
create or replace function aureka_system.meeting_attendance_digest(a aureka_system.pmkp_meeting_attendance)
returns text language sql immutable security invoker set search_path='' as $$
 select encode(extensions.digest(convert_to(jsonb_build_array(a.meeting_id,a.invitee_id,a.attendee_user_id,a.attendee_name,a.attendee_room_id,a.attendance_status,extract(epoch from a.attendance_at))::text,'UTF8'),'sha256'),'hex')
$$;
revoke all on function aureka_system.meeting_attendance_digest(aureka_system.pmkp_meeting_attendance) from public,anon,authenticated,service_role;
create or replace function public.aureka_meeting_evidence(p_meeting_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m record; v jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(aureka_system.can_manage_pmkp_workspace(),false)
 or not coalesce(public.aureka_has_permission('hr.read.directory'),false)
 then raise exception 'Akses bukti rapat ditolak.' using errcode='42501';end if;
 select x.id,x.status into m from aureka_system.pmkp_meetings x where x.id=p_meeting_id and aureka_system.can_access_room_or_global(x.room_id);
 if not found then raise exception 'Rapat tidak tersedia.' using errcode='42501';end if;
 with invitees as materialized (
 select i.id,i.response_status,i.delivery_status from aureka_system.pmkp_meeting_invitees i where i.meeting_id=m.id and aureka_system.can_access_room_or_global(i.invited_room_id)
 ), attendance as materialized (
 select a.id,a.attendee_name,a.attendance_status,a.attendance_at,a.invitee_id,
 l.staff_id,coalesce(l.source_digest=aureka_system.meeting_attendance_digest(a) and a.attendance_status='hadir' and a.attendance_at is not null,false) live
 from aureka_system.pmkp_meeting_attendance a left join aureka_system.meeting_attendance_staff_links l on l.attendance_id=a.id
 where a.meeting_id=m.id and aureka_system.can_access_room_or_global(a.attendee_room_id)
 ), acts as materialized (
 select distinct a.id,a.status from aureka_governance.action_source_links l join aureka_governance.actions a on a.id=l.action_id
 where l.source_kind='meeting' and l.source_id=m.id and l.unlinked_at is null and aureka_system.can_access_room_or_global(a.assigned_room_id)
 )
 select jsonb_build_object('meeting_id',m.id,'basis','meeting_evidence_v1',
 'invited',(select count(*) from invitees where delivery_status<>'cancelled'),
 'accepted',(select count(*) from invitees where delivery_status<>'cancelled' and response_status='accepted'),
 'attendance_records',(select count(*) from attendance),
 'present_records',(select count(*) from attendance where attendance_status='hadir' and attendance_at is not null),
 'present_invitees',(select count(distinct i.id) from invitees i join attendance a on a.invitee_id=i.id where i.delivery_status<>'cancelled' and a.attendance_status='hadir' and a.attendance_at is not null),
 'linked_staff_records',(select count(*) from attendance where live),
 'stale_links',(select count(*) from attendance where staff_id is not null and not live),
 'finalized_minutes',exists(select 1 from aureka_system.pmkp_meeting_minutes x where x.meeting_id=m.id and x.finalized_at is not null),
 'actions',(select count(*) from acts),'verified_actions',(select count(*) from acts where status='terverifikasi'),
 'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.attendance_at desc nulls last,x.id) from (select * from attendance order by attendance_at desc nulls last,id limit 100) x),'[]'::jsonb))
 into v;
 return v;
end;$$;
revoke all on function public.aureka_meeting_evidence(uuid) from public,anon;
grant execute on function public.aureka_meeting_evidence(uuid) to authenticated;
create or replace function public.aureka_link_meeting_attendance_staff(p_meeting_id uuid,p_attendance_id uuid,p_employee_code text,p_expected_staff uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a aureka_system.pmkp_meeting_attendance%rowtype; s record; v_digest text;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(aureka_system.can_manage_pmkp_workspace(),false)
 or not coalesce(public.aureka_has_permission('hr.read.directory'),false)
 then raise exception 'Akses rekonsiliasi kehadiran ditolak.' using errcode='42501';end if;
 select x.* into a from aureka_system.pmkp_meeting_attendance x join aureka_system.pmkp_meetings m on m.id=x.meeting_id
 where m.id=p_meeting_id and x.id=p_attendance_id and aureka_system.can_access_room_or_global(m.room_id) and aureka_system.can_access_room_or_global(x.attendee_room_id) for update of x;
 if not found or a.attendance_status<>'hadir' or a.attendance_at is null then raise exception 'Kehadiran aktual belum tersedia.' using errcode='22023';end if;
 select d.id,d.display_name,d.employee_code into s from aureka_quality.staff_directory d where d.employee_code=btrim(p_employee_code) and d.directory_status='available';
 if not found then raise exception 'Kode staf aktif tidak ditemukan.' using errcode='22023';end if;
 if p_expected_staff is null then return jsonb_build_object('attendance_id',a.id,'staff_id',s.id,'display_name',s.display_name,'employee_code',s.employee_code,'linked',false);end if;
 if p_expected_staff<>s.id then raise exception 'Identitas staf berubah. Periksa ulang.' using errcode='22023';end if;
 v_digest:=aureka_system.meeting_attendance_digest(a);
 if exists(select 1 from aureka_system.meeting_attendance_staff_links l where l.attendance_id=a.id and l.staff_id<>s.id) then raise exception 'Kehadiran sudah tertaut ke staf lain. Tarik tautan sebelum koreksi.' using errcode='22023';end if;
 insert into aureka_system.meeting_attendance_staff_links(attendance_id,staff_id,source_digest,linked_by)
 values(a.id,s.id,v_digest,auth.uid()) on conflict(attendance_id) do update set source_digest=excluded.source_digest,linked_by=excluded.linked_by,linked_at=now();
 perform aureka_governance.write_audit('link','meeting_attendance',a.id::text,jsonb_build_object('meeting_id',p_meeting_id,'staff_id',s.id));
 return jsonb_build_object('attendance_id',a.id,'staff_id',s.id,'display_name',s.display_name,'employee_code',s.employee_code,'linked',true);
end;$$;
revoke all on function public.aureka_link_meeting_attendance_staff(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.aureka_link_meeting_attendance_staff(uuid,uuid,text,uuid) to authenticated;
create or replace function public.aureka_unlink_meeting_attendance_staff(p_meeting_id uuid,p_attendance_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_staff uuid;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(aureka_system.can_manage_pmkp_workspace(),false)
 or not coalesce(public.aureka_has_permission('hr.read.directory'),false)
 then raise exception 'Akses koreksi kehadiran ditolak.' using errcode='42501';end if;
 perform 1 from aureka_system.pmkp_meeting_attendance a join aureka_system.pmkp_meetings m on m.id=a.meeting_id
 where m.id=p_meeting_id and a.id=p_attendance_id and aureka_system.can_access_room_or_global(m.room_id) and aureka_system.can_access_room_or_global(a.attendee_room_id) for update of a;
 if not found then raise exception 'Kehadiran tidak tersedia.' using errcode='42501';end if;
 delete from aureka_system.meeting_attendance_staff_links where attendance_id=p_attendance_id returning staff_id into v_staff;
 if found then perform aureka_governance.write_audit('unlink','meeting_attendance',p_attendance_id::text,jsonb_build_object('meeting_id',p_meeting_id,'staff_id',v_staff));end if;
 return true;
end;$$;
revoke all on function public.aureka_unlink_meeting_attendance_staff(uuid,uuid) from public,anon;
grant execute on function public.aureka_unlink_meeting_attendance_staff(uuid,uuid) to authenticated;
create or replace function public.aureka_staff_meeting_history(p_staff_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('hr.read.directory'),false)
 or not coalesce(aureka_system.can_manage_pmkp_workspace(),false)
 then raise exception 'Akses riwayat rapat ditolak.' using errcode='42501';end if;
 with rows as materialized (
 select distinct m.id,m.meeting_code,m.title,m.meeting_date
 from aureka_system.meeting_attendance_staff_links l join aureka_system.pmkp_meeting_attendance a on a.id=l.attendance_id
 join aureka_system.pmkp_meetings m on m.id=a.meeting_id
 where l.staff_id=p_staff_id and a.attendance_status='hadir' and a.attendance_at is not null and l.source_digest=aureka_system.meeting_attendance_digest(a)
 and aureka_system.can_access_room_or_global(m.room_id) and aureka_system.can_access_room_or_global(a.attendee_room_id)
 )
 select jsonb_build_object('staff_id',p_staff_id,'total',(select count(*) from rows),'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.meeting_date desc,x.id) from (select * from rows order by meeting_date desc,id limit 100) x),'[]'::jsonb)) into v;
 return v;
end;$$;
revoke all on function public.aureka_staff_meeting_history(uuid) from public,anon;
grant execute on function public.aureka_staff_meeting_history(uuid) to authenticated;
do $test$ begin
 begin perform public.aureka_meeting_evidence('00000000-0000-0000-0000-000000000000');raise exception 'unauthorized access';exception when insufficient_privilege then null;end;
 begin perform public.aureka_staff_meeting_history('00000000-0000-0000-0000-000000000000');raise exception 'unauthorized history';exception when insufficient_privilege then null;end;
 begin perform public.aureka_link_meeting_attendance_staff('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000','test',null);raise exception 'unauthorized link';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_system.meeting_attendance_staff_links','SELECT') or has_function_privilege('anon','public.aureka_meeting_evidence(uuid)','EXECUTE') then raise exception 'unexpected grants';end if;
end;$test$;

