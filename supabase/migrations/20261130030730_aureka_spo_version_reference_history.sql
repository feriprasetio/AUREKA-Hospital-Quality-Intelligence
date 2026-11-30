CREATE OR REPLACE FUNCTION aureka_quality.guard_standard_operating_procedure()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'aureka_quality', 'aureka_system', 'public'
AS $function$
DECLARE v_actor uuid:=auth.uid(); v_role text:=aureka_system.current_role_code();
BEGIN
 IF v_actor IS NULL OR coalesce(v_role,'') NOT IN ('ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR') THEN
  RAISE EXCEPTION 'Akses pengelolaan SPO tidak diizinkan.' USING ERRCODE='42501';
 END IF;
 IF NEW.updated_by IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'updated_by harus menunjukkan pengguna aktif.' USING ERRCODE='42501'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.created_by IS NULL THEN NEW.created_by:=v_actor; ELSIF NEW.created_by IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'created_by tidak dapat mewakili pengguna lain.' USING ERRCODE='42501'; END IF;
  IF NEW.status<>'draft' THEN RAISE EXCEPTION 'SPO baru harus dimulai sebagai draf.'; END IF;
  NEW.approved_by:=NULL; NEW.approved_at:=NULL;
 ELSE
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'Identitas pembuat SPO tidak dapat diubah.' USING ERRCODE='42501'; END IF;
  IF OLD.status IN ('approved','archived') AND ROW(
   NEW.title,NEW.document_number,NEW.revision_number,NEW.page_count,NEW.issue_date,NEW.approval_title,NEW.approval_name,NEW.approval_identifier,
   NEW.understanding,NEW.purpose,NEW.policy,NEW.procedure_steps,NEW.related_units,NEW.flowchart,NEW.source_file_name,NEW.source_file_mime_type,
   NEW.source_file_size_bytes,NEW.source_storage_path,NEW.source_sha256
  ) IS DISTINCT FROM ROW(
   OLD.title,OLD.document_number,OLD.revision_number,OLD.page_count,OLD.issue_date,OLD.approval_title,OLD.approval_name,OLD.approval_identifier,
   OLD.understanding,OLD.purpose,OLD.policy,OLD.procedure_steps,OLD.related_units,OLD.flowchart,OLD.source_file_name,OLD.source_file_mime_type,
   OLD.source_file_size_bytes,OLD.source_storage_path,OLD.source_sha256
  ) THEN RAISE EXCEPTION 'SPO yang disahkan terkunci. Buat revisi baru untuk mengubah isinya.'; END IF;
  IF OLD.status='archived' AND NEW.status IS DISTINCT FROM 'archived' THEN RAISE EXCEPTION 'Arsip SPO tidak dapat diaktifkan ulang. Buat revisi baru.'; END IF;
  IF OLD.status='approved' AND NEW.status NOT IN ('approved','archived') THEN RAISE EXCEPTION 'SPO yang telah disahkan hanya dapat diarsipkan.'; END IF;
 END IF;
 IF NEW.status='approved' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'approved') THEN
  IF coalesce(v_role,'') NOT IN ('ADMIN','PMKP','DIREKTUR') THEN RAISE EXCEPTION 'Pengesahan hanya dapat dilakukan oleh ADMIN, PMKP, atau Direktur.' USING ERRCODE='42501'; END IF;
  IF OLD.status IS DISTINCT FROM 'pending_review' THEN RAISE EXCEPTION 'SPO harus diajukan untuk telaah sebelum pengesahan.'; END IF;
  IF nullif(btrim(NEW.document_number),'') IS NULL OR nullif(btrim(NEW.revision_number),'') IS NULL THEN RAISE EXCEPTION 'Nomor dokumen dan revisi wajib sebelum pengesahan.'; END IF;
  NEW.approved_by:=v_actor; NEW.approved_at:=now();
 END IF;
 IF TG_OP='UPDATE' AND OLD.status IN ('approved','archived') THEN NEW.approved_by:=OLD.approved_by; NEW.approved_at:=OLD.approved_at; ELSIF NEW.status<>'approved' THEN NEW.approved_by:=NULL; NEW.approved_at:=NULL; END IF;
 NEW.updated_at:=now();
 RETURN NEW;
END;
$function$;
create unique index spo_approved_revision_identity on aureka_quality.standard_operating_procedures(lower(btrim(document_number)),lower(btrim(revision_number))) where status in ('approved','archived') and nullif(btrim(document_number),'') is not null;
create function aureka_quality.spo_content_snapshot(s aureka_quality.standard_operating_procedures) returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('title',s.title,'document_number',s.document_number,'revision_number',s.revision_number,'page_count',s.page_count,'issue_date',s.issue_date,'approval_title',s.approval_title,'approval_name',s.approval_name,'approval_identifier',s.approval_identifier,'understanding',s.understanding,'purpose',s.purpose,'policy',s.policy,'procedure_steps',s.procedure_steps,'related_units',s.related_units,'flowchart',s.flowchart,'source_sha256',s.source_sha256)
$$;
revoke all on function aureka_quality.spo_content_snapshot(aureka_quality.standard_operating_procedures) from public,anon,authenticated,service_role;
create table aureka_quality.spo_reference_history(
 id uuid primary key default gen_random_uuid(),
 sop_id uuid not null references aureka_quality.standard_operating_procedures(id) on delete restrict,
 target_kind text not null check(target_kind in ('indicator','pathway','fmea','education','clinical_audit','action')),
 target_id uuid not null,
 snapshot jsonb not null,
 status_at_link text not null,
 linked_by uuid not null references auth.users(id),
 linked_at timestamptz not null default now(),
 withdrawn_by uuid references auth.users(id),
 withdrawn_at timestamptz
);
create unique index spo_reference_active on aureka_quality.spo_reference_history(sop_id,target_kind,target_id) where withdrawn_at is null;
alter table aureka_quality.spo_reference_history enable row level security;
revoke all on aureka_quality.spo_reference_history from public,anon,authenticated,service_role;
create function aureka_quality.capture_spo_action_reference() returns trigger language plpgsql security definer set search_path='' as $$
declare s aureka_quality.standard_operating_procedures%rowtype;
begin
 if new.source_kind<>'sop' then return new;end if;
 if new.unlinked_at is not null then
 update aureka_quality.spo_reference_history set withdrawn_at=new.unlinked_at,withdrawn_by=new.unlinked_by where sop_id=new.source_id and target_kind='action' and target_id=new.action_id and withdrawn_at is null;
 elsif tg_op='INSERT' or old.unlinked_at is not null then
 select * into s from aureka_quality.standard_operating_procedures where id=new.source_id for share;
 if not found or new.linked_by is null then raise exception 'Sumber SPO tidak tersedia.' using errcode='22023';end if;
 insert into aureka_quality.spo_reference_history(sop_id,target_kind,target_id,snapshot,status_at_link,linked_by,linked_at) values(s.id,'action',new.action_id,aureka_quality.spo_content_snapshot(s),s.status,new.linked_by,new.linked_at);
 end if;
 return new;
end;$$;
revoke all on function aureka_quality.capture_spo_action_reference() from public,anon,authenticated,service_role;
create trigger capture_spo_action_reference after insert or update of unlinked_at on aureka_governance.action_source_links for each row execute function aureka_quality.capture_spo_action_reference();
create function public.aureka_spo_reference_catalog(p_sop_id uuid,p_kind text,p_search text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) then raise exception 'Akses referensi SPO ditolak.' using errcode='42501';end if;
 if p_kind not in ('indicator','pathway','fmea','education','clinical_audit') or not exists(select 1 from aureka_quality.standard_operating_procedures where id=p_sop_id and status='approved') then raise exception 'Referensi klinis memerlukan SPO disahkan.' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.label,x.source_id),'[]'::jsonb) into v from (select c.source_id,c.label,c.source_status from aureka_governance.improvement_source_catalog(p_kind) c where lower(coalesce(c.source_status,'')) not in ('archived','dibatalkan','cancelled','canceled','withdrawn','revoked','inactive') and position(lower(btrim(coalesce(p_search,''))) in lower(c.label))>0 order by c.label,c.source_id limit 50) x;
 return jsonb_build_object('sop_id',p_sop_id,'kind',p_kind,'rows',v);
end;$$;
create function public.aureka_set_spo_reference(p_sop_id uuid,p_kind text,p_target_id uuid,p_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare s aureka_quality.standard_operating_procedures%rowtype; c record;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) then raise exception 'Akses referensi SPO ditolak.' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('indicator','pathway','fmea','education','clinical_audit') or p_active is null then raise exception 'Jenis referensi tidak valid.' using errcode='22023';end if;
 select * into s from aureka_quality.standard_operating_procedures where id=p_sop_id for share;
 if not found then raise exception 'SPO tidak tersedia.' using errcode='42501';end if;
 select * into c from aureka_governance.improvement_source_catalog(p_kind) where source_id=p_target_id;
 if not found then raise exception 'Target tidak tersedia.' using errcode='42501';end if;
 if p_active then
 if s.status<>'approved' or lower(coalesce(c.source_status,'')) in ('archived','dibatalkan','cancelled','canceled','withdrawn','revoked','inactive') then raise exception 'SPO atau target tidak aktif.' using errcode='22023';end if;
 insert into aureka_quality.spo_reference_history(sop_id,target_kind,target_id,snapshot,status_at_link,linked_by) values(s.id,p_kind,p_target_id,aureka_quality.spo_content_snapshot(s),s.status,auth.uid()) on conflict(sop_id,target_kind,target_id) where withdrawn_at is null do nothing;
 else update aureka_quality.spo_reference_history set withdrawn_at=now(),withdrawn_by=auth.uid() where sop_id=s.id and target_kind=p_kind and target_id=p_target_id and withdrawn_at is null;
 end if;
 if found then perform aureka_governance.write_audit(case when p_active then 'link' else 'unlink' end,'spo_reference',s.id::text,jsonb_build_object('target_kind',p_kind,'target_id',p_target_id));end if;
 return true;
end;$$;
create function public.aureka_spo_reference_history(p_sop_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s aureka_quality.standard_operating_procedures%rowtype; v jsonb;
begin
 if auth.uid() is null or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) then raise exception 'Akses riwayat referensi SPO ditolak.' using errcode='42501';end if;
 select * into s from aureka_quality.standard_operating_procedures where id=p_sop_id;
 if not found then raise exception 'SPO tidak tersedia.' using errcode='42501';end if;
 with visible as materialized (
 select h.id,h.target_kind,h.target_id,a.title label,h.linked_at,h.withdrawn_at,h.status_at_link,h.snapshot->>'revision_number' revision,
 h.snapshot=aureka_quality.spo_content_snapshot(s) content_matches
 from aureka_quality.spo_reference_history h join aureka_governance.actions a on h.target_kind='action' and a.id=h.target_id
 where h.sop_id=s.id and aureka_system.can_access_room_or_global(a.assigned_room_id)
 union all
 select h.id,h.target_kind,h.target_id,c.label,h.linked_at,h.withdrawn_at,h.status_at_link,h.snapshot->>'revision_number',h.snapshot=aureka_quality.spo_content_snapshot(s)
 from aureka_quality.spo_reference_history h cross join lateral (select x.label from aureka_governance.improvement_source_catalog(case when h.target_kind='action' then 'sop' else h.target_kind end) x where x.source_id=h.target_id) c
 where h.sop_id=s.id and h.target_kind<>'action'
 )
 select jsonb_build_object('sop_id',s.id,'status',s.status,'revision',s.revision_number,'total',(select count(*) from visible),'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.linked_at desc,x.id) from (select * from visible order by linked_at desc,id limit 100) x),'[]'::jsonb)) into v;
 return v;
end;$$;
revoke all on function public.aureka_spo_reference_catalog(uuid,text,text),public.aureka_set_spo_reference(uuid,text,uuid,boolean),public.aureka_spo_reference_history(uuid) from public,anon;
grant execute on function public.aureka_spo_reference_catalog(uuid,text,text),public.aureka_set_spo_reference(uuid,text,uuid,boolean),public.aureka_spo_reference_history(uuid) to authenticated;
do $$begin
 begin perform public.aureka_spo_reference_history('00000000-0000-0000-0000-000000000000');raise exception 'Unauthorized history';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_quality.spo_reference_history','SELECT') or has_function_privilege('anon','public.aureka_spo_reference_history(uuid)','EXECUTE') then raise exception 'Unexpected grant';end if;
end;$$;

