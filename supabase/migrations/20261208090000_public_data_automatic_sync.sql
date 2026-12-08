-- Additive, default-deny policy for routine public INM. Existing validation triggers remain authoritative.
create table if not exists aureka_system.public_auto_policy (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null,
  approved_by uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
create table if not exists aureka_system.public_auto_policy_events (
  id uuid primary key default gen_random_uuid(),
  enabled boolean not null,
  actor_id uuid not null,
  changed_at timestamptz not null default clock_timestamp()
);
alter table aureka_system.public_auto_policy enable row level security;
alter table aureka_system.public_auto_policy_events enable row level security;
revoke all on aureka_system.public_auto_policy,aureka_system.public_auto_policy_events from public,anon,authenticated;
alter table aureka_system.public_portal_snapshots add column if not exists publication_mode text not null default 'manual' check(publication_mode in ('manual','automatic'));
alter table aureka_system.public_portal_snapshots add column if not exists policy_approved_at timestamptz;

create or replace function public.aureka_public_auto_policy()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT') then
  raise exception 'Akses ditolak.' using errcode='42501';
 end if;
 return jsonb_build_object('enabled',coalesce((select enabled from aureka_system.public_auto_policy where singleton),false));
end;$$;
revoke all on function public.aureka_public_auto_policy() from public,anon;
grant execute on function public.aureka_public_auto_policy() to authenticated;

create or replace function public.aureka_set_public_auto_policy(p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_at timestamptz:=clock_timestamp();
begin
 if v_actor is null or p_enabled is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'')<>'DIREKTUR' then
  raise exception 'Otorisasi kebijakan hanya untuk Direktur aktif.' using errcode='42501';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('aureka-public-portal-inm'));
 insert into aureka_system.public_auto_policy(singleton,enabled,approved_by,updated_at)
 values(true,p_enabled,v_actor,v_at)
 on conflict(singleton) do update set enabled=excluded.enabled,approved_by=excluded.approved_by,updated_at=excluded.updated_at;
 insert into aureka_system.public_auto_policy_events(enabled,actor_id,changed_at) values(p_enabled,v_actor,v_at);
 return true;
end;$$;
revoke all on function public.aureka_set_public_auto_policy(boolean) from public,anon;
grant execute on function public.aureka_set_public_auto_policy(boolean) to authenticated;

-- Only period labels, never patient observations. The existing calculator rechecks full hospital scope.
create or replace function public.aureka_public_sync_periods()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_month date:=date_trunc('month',now() at time zone 'Asia/Pontianak')::date;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT')
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) then
  raise exception 'Akses sumber ditolak.' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(p.period order by p.period desc) from (
  select distinct to_char(r.record_date,'YYYY-MM') period
  from aureka_quality.quality_records r
  where r.status='validated' and r.record_date<v_month and r.record_date>=v_month-interval '24 months'
  and aureka_system.has_quality_room_access(r.room_id)
  and exists(select 1 from aureka_quality.indicator_profiles i where i.room_id=r.room_id and i.profile_year=r.profile_year
   and i.is_active and i.status='published' and i.indicator_type ilike 'INM%')
  order by period desc limit 3
 ) p),'[]'::jsonb);
end;$$;
revoke all on function public.aureka_public_sync_periods() from public,anon;
grant execute on function public.aureka_public_sync_periods() to authenticated;

-- Existing stage function and BEFORE INSERT triggers retain payload, source, actor and INM attestation checks.
-- A policy is not a blanket approval: only complete INM for a newer, closed month can bypass per-draft review.
create or replace function public.aureka_auto_sync_public_snapshot(p_domain text,p_period_label text,p_payload jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 v_actor uuid:=auth.uid(); v_role text:=aureka_system.current_role_code();
 v_policy aureka_system.public_auto_policy%rowtype;
 v_latest aureka_system.public_portal_snapshots%rowtype;
 v_today date:=(now() at time zone 'Asia/Pontianak')::date;
 v_auto boolean:=false;
begin
 if v_actor is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(v_role,'') not in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT') then
  raise exception 'Akses sinkronisasi ditolak.' using errcode='42501';
 end if;
 if p_domain is null or p_domain not in ('inm','safety','risk') or p_period_label is null
 or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>65536
 or (p_domain='inm' and p_period_label !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$')
 or (p_domain<>'inm' and p_period_label !~ '^20[0-9]{2}$') then
  raise exception 'Kontrak sinkronisasi tidak valid.' using errcode='22023';
 end if;
 if (p_domain='inm' and p_period_label>=to_char(v_today,'YYYY-MM'))
 or (p_domain<>'inm' and p_period_label>to_char(v_today,'YYYY')) then
  raise exception 'Periode sinkronisasi belum tersedia.' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('aureka-public-portal-'||p_domain));
 select * into v_latest from aureka_system.public_portal_snapshots where domain=p_domain and status='published' limit 1;
 if v_latest.id is not null and v_latest.period_label>p_period_label then return 'older'; end if;
 if v_latest.id is not null and v_latest.period_label=p_period_label and v_latest.payload=p_payload then return 'unchanged'; end if;
 if exists(select 1 from aureka_system.public_portal_snapshots where domain=p_domain and period_label=p_period_label and status='withdrawn') then return 'withdrawn'; end if;
 -- Preserve independent review of existing pending drafts, including initial publication.
 if exists(select 1 from aureka_system.public_portal_snapshots where domain=p_domain and period_label=p_period_label and status='draft' and payload=p_payload) then return 'review'; end if;
 if p_domain='inm' and v_role in ('ADMIN','PMKP','DIREKTUR') and jsonb_typeof(p_payload->'indicators')='array' then
  select * into v_policy from aureka_system.public_auto_policy where singleton;
  v_auto:=coalesce(v_policy.enabled,false) and v_actor<>v_policy.approved_by
   and jsonb_array_length(p_payload->'indicators')=13
   and (v_latest.id is null or v_latest.period_label<p_period_label)
   and exists(select 1 from aureka_system.user_profiles u join aureka_system.app_roles r on r.id=u.role_id
     where u.user_id=v_policy.approved_by and u.is_active and u.deactivated_at is null and not coalesce(u.must_change_password,false)
     and r.is_active and r.code='DIREKTUR')
   and not exists(select 1 from aureka_system.public_portal_snapshots where domain='inm' and status='withdrawn' and withdrawn_at>=v_policy.updated_at);
 end if;
 if v_auto then
  -- Any source/attestation failure rolls back the entire supersession transaction.
  update aureka_system.public_portal_snapshots set status='superseded' where domain=p_domain and status='published';
  insert into aureka_system.public_portal_snapshots(domain,period_label,payload,status,created_by,approved_by,published_at,publication_mode,policy_approved_at)
  values(p_domain,p_period_label,p_payload,'published',v_actor,v_policy.approved_by,now(),'automatic',v_policy.updated_at);
  return 'published';
 end if;
 perform public.aureka_stage_public_portal_snapshot(p_domain,p_period_label,p_payload);
 return 'staged';
end;$$;
revoke all on function public.aureka_auto_sync_public_snapshot(text,text,jsonb) from public,anon;
grant execute on function public.aureka_auto_sync_public_snapshot(text,text,jsonb) to authenticated;

-- Include the audit mode in the authorized register without broadening access.
create or replace function public.aureka_manage_public_portal_snapshots()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT') then
  raise exception 'Akses konsol publikasi ditolak.' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'domain',domain,'period',period_label,'status',status,'payload',payload,
  'created_at',created_at,'created_by',created_by,'approved_by',approved_by,'published_at',published_at,'publication_mode',publication_mode,
  'policy_approved_at',policy_approved_at) order by created_at desc) from (
   select * from aureka_system.public_portal_snapshots order by created_at desc limit 100
  ) s),'[]'::jsonb);
end;$$;
revoke all on function public.aureka_manage_public_portal_snapshots() from public,anon;
grant execute on function public.aureka_manage_public_portal_snapshots() to authenticated;

do $$begin
 if has_function_privilege('anon','public.aureka_auto_sync_public_snapshot(text,text,jsonb)','EXECUTE')
 or has_function_privilege('anon','public.aureka_set_public_auto_policy(boolean)','EXECUTE')
 or has_function_privilege('anon','public.aureka_public_sync_periods()','EXECUTE')
 or has_function_privilege('anon','public.aureka_public_auto_policy()','EXECUTE') then
  raise exception 'Public write or private policy RPC exposed';
 end if;
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='aureka_system.public_portal_snapshots'::regclass
 and tgname='aureka_require_inm_server_attestation' and tgenabled='O')
 or not exists(select 1 from pg_catalog.pg_trigger where tgrelid='aureka_system.public_portal_snapshots'::regclass
 and tgname='aureka_publication_source_contract' and tgenabled='O') then
  raise exception 'Publication source guards required';
 end if;
end;$$;
