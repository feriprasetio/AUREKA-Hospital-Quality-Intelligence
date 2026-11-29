
-- Source-first improvement: one atomic transaction, existing canonical RTL and audit APIs.
create table if not exists aureka_governance.source_action_requests(
 actor_id uuid not null,
 request_id uuid not null,
 source_kind text not null,
 source_id uuid not null,
 request_digest text not null check(request_digest ~ '^[a-f0-9]{64}$'),
 action_id uuid not null references aureka_governance.actions(id) on delete restrict,
 created_at timestamptz not null default now(),
 primary key(actor_id,request_id)
);
alter table aureka_governance.source_action_requests enable row level security;
revoke all on aureka_governance.source_action_requests from public,anon,authenticated;
create or replace function public.aureka_create_source_action(p_kind text,p_source_id uuid,p_request_id uuid,p_action jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();v_source record;v_payload jsonb;v_digest text;v_previous record;v_id uuid;v_key text;v_level text;v_room bigint;
begin
 if v_actor is null or not coalesce(aureka_system.password_rotation_complete(),false) or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP') then
  raise exception 'Hanya pengelola PMKP berwenang dapat membuat RTL.' using errcode='42501';
 end if;
 if p_source_id is null or p_request_id is null or p_kind is null or p_kind not in ('indicator','incident','investigation','risk','fmea','mitigation','pathway','clinical_audit','priority','annual_activity','meeting','education','sop')
 or jsonb_typeof(p_action) is distinct from 'object' or octet_length(p_action::text)>24000
 or (p_action - array['title','description','responsible_level','assigned_to_name','assigned_room_id','due_date','expected_output','improvement_method','cycle_plan','cycle_do','cycle_study_check','cycle_act'])<>'{}'::jsonb
 then raise exception 'Kontrak pembuatan RTL tidak valid.' using errcode='22023';end if;
 select * into v_source from aureka_governance.improvement_source_catalog(p_kind) c where c.source_id=p_source_id;
 if not found then raise exception 'Sumber tidak tersedia pada cakupan akses.' using errcode='42501';end if;
 v_level:=p_action->>'responsible_level';
 v_room:=nullif(p_action->>'assigned_room_id','')::bigint;
 if v_level is null or v_level not in ('DEWAN_PENGAWAS','DIREKTUR','KABID','UNIT') or (v_level='UNIT' and v_room is null)
 or (v_room is not null and (not aureka_system.can_access_room_or_global(v_room) or not exists(select 1 from public.master_rooms m where m.id=v_room and m.is_active)))
 then raise exception 'Penanggung jawab atau unit tidak valid.' using errcode='22023';end if;
 foreach v_key in array array['title','expected_output','cycle_plan','cycle_do','cycle_study_check','cycle_act'] loop
  if jsonb_typeof(p_action->v_key) is distinct from 'string' or length(btrim(p_action->>v_key)) not between 5 and 4000 then
   raise exception 'Lengkapi judul, output dan seluruh siklus perbaikan.' using errcode='22023';end if;
 end loop;
 if p_action->>'improvement_method' is null or p_action->>'improvement_method' not in ('PDCA','PDSA') or nullif(p_action->>'due_date','') is null then
  raise exception 'Metode dan tenggat RTL diperlukan.' using errcode='22023';end if;
 perform (p_action->>'due_date')::date;
 v_payload:=p_action;
 v_digest:=encode(sha256(convert_to(jsonb_build_object('kind',p_kind,'source_id',p_source_id,'action',v_payload)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtext(v_actor::text),hashtext(p_request_id::text));
 select * into v_previous from aureka_governance.source_action_requests r where r.actor_id=v_actor and r.request_id=p_request_id;
 if found then
  if v_previous.request_digest<>v_digest then raise exception 'Permintaan sudah digunakan dengan isi berbeda. Periksa RTL terkait sebelum membuat baru.' using errcode='22023';end if;
  if not exists(select 1 from aureka_governance.actions a where a.id=v_previous.action_id and aureka_system.can_access_room_or_global(a.assigned_room_id)) then raise exception 'RTL tidak tersedia pada cakupan akses.' using errcode='42501';end if;
  return jsonb_build_object('action_id',v_previous.action_id,'source_kind',p_kind,'source_id',p_source_id,'replayed',true);
 end if;
 if lower(coalesce(v_source.source_status,'')) in ('archived','dibatalkan','cancelled','canceled','withdrawn','revoked','inactive') then
  raise exception 'Sumber tidak aktif; tidak dapat membuat RTL baru.' using errcode='22023';end if;
 v_id:=public.aureka_gov_save_action(v_payload);
 if v_id is null or not public.aureka_set_action_source(v_id,p_kind,p_source_id,true) then
  raise exception 'Penyimpanan relasi RTL belum berhasil.';end if;
 insert into aureka_governance.source_action_requests(actor_id,request_id,source_kind,source_id,request_digest,action_id)
 values(v_actor,p_request_id,p_kind,p_source_id,v_digest,v_id);
 return jsonb_build_object('action_id',v_id,'source_kind',p_kind,'source_id',p_source_id,'replayed',false);
end;
$$;
revoke all on function public.aureka_create_source_action(text,uuid,uuid,jsonb) from public,anon;
grant execute on function public.aureka_create_source_action(text,uuid,uuid,jsonb) to authenticated;
comment on function public.aureka_create_source_action(text,uuid,uuid,jsonb) is 'Atomic source-linked new RTL using existing governance create and link operations. Idempotent actor/request receipt; no implicit source or clinical state changes.';
do $$begin
 if has_function_privilege('anon','public.aureka_create_source_action(text,uuid,uuid,jsonb)','EXECUTE') or has_table_privilege('authenticated','aureka_governance.source_action_requests','SELECT') then raise exception 'Unexpected source-action exposure';end if;
 begin perform public.aureka_create_source_action('meeting',gen_random_uuid(),gen_random_uuid(),'{}'); raise exception 'Unauthenticated source action accepted'; exception when insufficient_privilege then null; end;
end;$$;

