CREATE OR REPLACE FUNCTION public.aureka_link_meeting_attendance_staff(p_meeting_id uuid, p_attendance_id uuid, p_employee_code text, p_expected_staff uuid DEFAULT NULL::uuid, p_expected_digest text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 v_digest:=aureka_system.meeting_attendance_digest(a);
 if p_expected_staff is null then return jsonb_build_object('attendance_id',a.id,'staff_id',s.id,'display_name',s.display_name,'employee_code',s.employee_code,'source_digest',v_digest,'attendee_name',a.attendee_name,'linked',false);end if;
 if p_expected_staff<>s.id then raise exception 'Identitas staf berubah. Periksa ulang.' using errcode='22023';end if;
 if p_expected_digest is distinct from v_digest then raise exception 'Data kehadiran berubah. Periksa ulang.' using errcode='22023';end if;
 if exists(select 1 from aureka_system.meeting_attendance_staff_links l where l.attendance_id=a.id and l.staff_id<>s.id) then raise exception 'Kehadiran sudah tertaut ke staf lain. Tarik tautan sebelum koreksi.' using errcode='22023';end if;
 insert into aureka_system.meeting_attendance_staff_links(attendance_id,staff_id,source_digest,linked_by)
 values(a.id,s.id,v_digest,auth.uid()) on conflict(attendance_id) do update set source_digest=excluded.source_digest,linked_by=excluded.linked_by,linked_at=now();
 perform aureka_governance.write_audit('link','meeting_attendance',a.id::text,jsonb_build_object('meeting_id',p_meeting_id,'staff_id',s.id));
 return jsonb_build_object('attendance_id',a.id,'staff_id',s.id,'display_name',s.display_name,'employee_code',s.employee_code,'source_digest',v_digest,'attendee_name',a.attendee_name,'linked',true);
end;$function$;
revoke all on function public.aureka_link_meeting_attendance_staff(uuid,uuid,text,uuid,text) from public,anon;
grant execute on function public.aureka_link_meeting_attendance_staff(uuid,uuid,text,uuid,text) to authenticated;
drop function public.aureka_link_meeting_attendance_staff(uuid,uuid,text,uuid);

