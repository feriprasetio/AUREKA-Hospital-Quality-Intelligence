
-- The only writer of INM server attestations is the trusted calculation Edge Function.
-- No patient values, tokens, or identifiers are returned by the scope RPC.
create table if not exists aureka_system.inm_server_attestations(
 actor_id uuid not null, period_label text not null check(period_label ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 payload jsonb not null, source_fingerprint text not null, created_at timestamptz not null default now(),
 primary key(actor_id,period_label)
);
alter table aureka_system.inm_server_attestations enable row level security;
revoke all on aureka_system.inm_server_attestations from public,anon,authenticated,service_role;
create or replace function aureka_system.inm_source_fingerprint(p_year integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with profiles as materialized (
  select i.* from aureka_quality.indicator_profiles i
  where i.profile_year=p_year and i.status='published' and i.is_active and i.indicator_type ilike 'INM%'
 ), records as materialized(
  select r.id,r.room_id,r.profile_year,r.record_date,r.status,r.created_at,r.updated_at,r.core_data
  from aureka_quality.quality_records r where r.profile_year=p_year and r.status='validated'
  and r.room_id in (select room_id from profiles)
 ), responses as materialized(
  select rr.record_id,rr.indicator_id,rr.review_status,rr.response_code,rr.response_label,rr.raw_value
  from aureka_quality.quality_record_responses rr
  join records r on r.id=rr.record_id join profiles i on i.id=rr.indicator_id
 ), digests as (
  select
   (select count(*) from profiles) profiles,
   (select count(*) from records) records,
   (select coalesce(string_agg(md5(to_jsonb(p)::text),'' order by p.id),'') from profiles p) p_digest,
   (select coalesce(string_agg(md5(to_jsonb(r)::text),'' order by r.id),'') from records r) r_digest,
   (select coalesce(string_agg(md5(to_jsonb(s)::text),'' order by s.record_id,s.indicator_id,md5(to_jsonb(s)::text)),'') from responses s) s_digest
 )
 select jsonb_build_object('profiles',profiles,'records',records,'fingerprint',
  encode(sha256(convert_to(p_digest||':'||r_digest||':'||s_digest,'UTF8')),'hex')) from digests
$$;
revoke all on function aureka_system.inm_source_fingerprint(integer) from public,anon,authenticated,service_role;
create or replace function public.aureka_inm_server_scope(p_year integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT')
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or p_year is null or p_year not between 2000 and 2099
 or exists(select 1 from aureka_quality.indicator_profiles i where i.profile_year=p_year and i.status='published' and i.is_active and i.indicator_type ilike 'INM%' and not aureka_system.has_quality_room_access(i.room_id))
 then raise exception 'Akses cakupan INM rumah sakit tidak tersedia.' using errcode='42501';end if;
 return aureka_system.inm_source_fingerprint(p_year);
end;
$$;
revoke all on function public.aureka_inm_server_scope(integer) from public,anon;
grant execute on function public.aureka_inm_server_scope(integer) to authenticated;
create or replace function public.aureka_register_inm_server_attestation(p_actor uuid,p_period text,p_payload jsonb,p_fingerprint text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_scope jsonb; v_year integer;
begin
 if p_actor is null or p_period is null or p_period !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'
 or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>65536
 or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'Bukti kalkulasi tidak valid.' using errcode='22023';end if;
 if not exists(select 1 from aureka_system.user_profiles u join aureka_system.app_roles r on r.id=u.role_id
 where u.user_id=p_actor and u.is_active and u.deactivated_at is null and not coalesce(u.must_change_password,false) and r.is_active
 and r.code in ('ADMIN','PMKP','DIREKTUR','MANAGEMENT')) then raise exception 'Aktor tidak aktif.' using errcode='42501';end if;
 v_year:=left(p_period,4)::integer;
 v_scope:=aureka_system.inm_source_fingerprint(v_year);
 if v_scope->>'fingerprint' is distinct from p_fingerprint or (v_scope->>'profiles')::integer<>13 then raise exception 'Sumber berubah atau profil belum lengkap.' using errcode='22023';end if;
 delete from aureka_system.inm_server_attestations where created_at<now()-interval '10 minutes';
 insert into aureka_system.inm_server_attestations(actor_id,period_label,payload,source_fingerprint)
 values(p_actor,p_period,p_payload,p_fingerprint)
 on conflict(actor_id,period_label) do update set payload=excluded.payload,source_fingerprint=excluded.source_fingerprint,created_at=now();
 return true;
end;
$$;
revoke all on function public.aureka_register_inm_server_attestation(uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.aureka_register_inm_server_attestation(uuid,text,jsonb,text) to service_role;
create or replace function aureka_system.require_inm_server_attestation()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_scope jsonb;
begin
 if new.domain is distinct from 'inm' then return new;end if;
 if tg_op='UPDATE' then
  if new.status is distinct from 'published' or old.status is not distinct from 'published' then return new;end if;
 end if;
 if auth.uid() is null or new.period_label is null or new.period_label !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Periode INM tidak valid.' using errcode='22023';end if;
 v_scope:=public.aureka_inm_server_scope(left(new.period_label,4)::integer);
 delete from aureka_system.inm_server_attestations a
 where a.actor_id=auth.uid() and a.period_label=new.period_label and a.payload=new.payload
 and a.source_fingerprint=v_scope->>'fingerprint' and a.created_at>=now()-interval '120 seconds';
 if not found then raise exception 'Bukti kalkulasi server INM tidak ada, kedaluwarsa, atau data sumber berubah. Muat ulang aplikasi dan buat ulang pratinjau.' using errcode='22023';end if;
 return new;
end;
$$;
revoke all on function aureka_system.require_inm_server_attestation() from public,anon,authenticated,service_role;
-- Activate only after the new frontend deployment has been confirmed.
comment on function aureka_system.require_inm_server_attestation() is 'Single-use, actor-bound, source-bound INM calculation proof. Attach trigger after compatible UI deployment.';

