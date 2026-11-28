-- Historical evidence, never a SIMRS encounter or a clinical sign-off.
create or replace function aureka_quality.history_iso_day(v text)
returns date language sql immutable strict security invoker set search_path='' as $f$
 select case when v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_input_is_valid(left(v,10),'date') then left(v,10)::date end
$f$;
create or replace function aureka_quality.history_staff_key(v text)
returns text language sql immutable strict security invoker set search_path='' as $f$
 select nullif(regexp_replace(lower(btrim(v)),'[^[:alnum:]]','','g'),'')
$f$;
-- Private evidence table; source records remain intact.
create table if not exists aureka_quality.historical_episode_evidence(
 episode_id uuid primary key default gen_random_uuid(),
 record_id uuid unique not null references aureka_quality.quality_records(id) on delete restrict,
 patient_id uuid not null, admission_day date not null, discharge_day date not null,
 verified_at timestamptz not null default now(),
 check(discharge_day>=admission_day)
);
alter table aureka_quality.historical_episode_evidence enable row level security;
revoke all on aureka_quality.historical_episode_evidence from public,anon,authenticated;
create table if not exists aureka_quality.historical_dpjp_evidence(
 record_id uuid primary key references aureka_quality.quality_records(id) on delete restrict,
 staff_id uuid not null references aureka_quality.staff_directory(id) on delete restrict,
 source_key_hash text not null, verified_at timestamptz not null default now(),
 method text not null default 'explicit_dpjp_exact_unique_master_v1'
);
alter table aureka_quality.historical_dpjp_evidence enable row level security;
revoke all on aureka_quality.historical_dpjp_evidence from public,anon,authenticated;
-- Never use record_date as an inferred admission date or generic Nama Dokter as DPJP.
create or replace view aureka_quality.historical_record_candidates with (security_invoker=true) as
with src as (
 select r.id,r.room_id,r.profile_year,r.status,r.patient_index_id,
  coalesce(nullif(btrim(r.core_data->>'admission_at'),''),nullif(btrim(r.core_data->'form_fields'->>'Tanggal Masuk'),''),nullif(btrim(r.core_data->'form_data'->>'Tanggal Masuk'),''),nullif(btrim(r.subject_json->>'admission_at'),'')) a,
  coalesce(nullif(btrim(r.core_data->>'discharge_at'),''),nullif(btrim(r.core_data->'form_fields'->>'Tanggal Keluar'),''),nullif(btrim(r.core_data->'form_data'->>'Tanggal Keluar'),''),nullif(btrim(r.subject_json->>'discharge_at'),'')) d,
  (select count(distinct aureka_quality.history_iso_day(v)) from unnest(array[r.core_data->>'admission_at',r.core_data->'form_fields'->>'Tanggal Masuk',r.core_data->'form_data'->>'Tanggal Masuk',r.subject_json->>'admission_at']) u(v) where nullif(btrim(v),'') is not null) a_variants,
  (select count(distinct aureka_quality.history_iso_day(v)) from unnest(array[r.core_data->>'discharge_at',r.core_data->'form_fields'->>'Tanggal Keluar',r.core_data->'form_data'->>'Tanggal Keluar',r.subject_json->>'discharge_at']) u(v) where nullif(btrim(v),'') is not null) d_variants,
  (select count(distinct aureka_quality.normalize_no_rm(v)) from unnest(array[r.core_data->>'medical_record_no',r.core_data->'form_fields'->>'No. Rekam Medis',r.core_data->'form_fields'->>'No. RM',r.core_data->'form_data'->>'No. Rekam Medis',r.core_data->'form_data'->>'No. RM']) u(v) where nullif(btrim(v),'') is not null) rm_variants,
  aureka_quality.normalize_no_rm(coalesce(nullif(btrim(r.core_data->>'medical_record_no'),''),nullif(btrim(r.core_data->'form_fields'->>'No. Rekam Medis'),''),nullif(btrim(r.core_data->'form_fields'->>'No. RM'),''),nullif(btrim(r.core_data->'form_data'->>'No. Rekam Medis'),''),nullif(btrim(r.core_data->'form_data'->>'No. RM'),''))) rm,
  (select count(distinct aureka_quality.history_staff_key(v)) from unnest(array[r.core_data->>'dpjp',r.subject_json->>'dpjp',r.core_data->'form_fields'->>'DPJP',r.core_data->'form_data'->>'DPJP',r.core_data->'form_fields'->>'Dpjp',r.core_data->'form_data'->>'Dpjp']) u(v) where nullif(btrim(v),'') is not null) dpjp_variants,
  (select min(aureka_quality.history_staff_key(v)) from unnest(array[r.core_data->>'dpjp',r.subject_json->>'dpjp',r.core_data->'form_fields'->>'DPJP',r.core_data->'form_data'->>'DPJP',r.core_data->'form_fields'->>'Dpjp',r.core_data->'form_data'->>'Dpjp']) u(v) where nullif(btrim(v),'') is not null) dpjp_key
 from aureka_quality.quality_records r where r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived'
), parsed as (
 select s.*,aureka_quality.history_iso_day(a) admission_day,aureka_quality.history_iso_day(d) discharge_day,
 exists(select 1 from aureka_quality.patient_index p where p.patient_id=s.patient_index_id and p.no_rm=s.rm) patient_key_matches
 from src s
), keys as (
 select patient_index_id,admission_day,discharge_day,count(*) n from parsed where patient_key_matches and rm_variants=1 and a_variants=1 and d_variants=1 and discharge_day>=admission_day group by 1,2,3
), staff as (
 select aureka_quality.history_staff_key(display_name) k,count(*) n,min(id::text)::uuid staff_id
 from aureka_quality.staff_directory where profession_group in ('Dokter','Dokter gigi') and directory_status='available' group by 1
)
select p.id,p.room_id,p.profile_year,p.status,p.patient_index_id,p.admission_day,p.discharge_day,
 case when not p.patient_key_matches or p.rm_variants<>1 then 'identity_unverified'
 when p.a_variants>1 or p.d_variants>1 then 'conflicting_dates'
 when p.admission_day is null or p.discharge_day is null then 'incomplete_dates'
 when p.discharge_day<p.admission_day then 'invalid_sequence'
 when k.n<>1 then 'repeated_key'
 else 'source_unique' end episode_state,
 case when p.dpjp_variants=0 then 'missing'
 when p.dpjp_variants<>1 then 'conflicting_source'
 when coalesce(s.n,0)<>1 then 'master_unmatched_or_ambiguous'
 when exists(select 1 from aureka_quality.quality_record_staff_attributions a where a.record_id=p.id and lower(btrim(a.field_key)) in ('dpjp','dokter penanggung jawab pasien') and a.staff_id<>s.staff_id) then 'existing_conflict'
 else 'source_exact' end dpjp_state,
 case when p.dpjp_variants=1 and s.n=1 then s.staff_id end staff_id,
 case when p.dpjp_variants=1 and s.n=1 then md5(p.dpjp_key) end dpjp_hash
from parsed p left join keys k on k.patient_index_id=p.patient_index_id and k.admission_day=p.admission_day and k.discharge_day=p.discharge_day
left join staff s on s.k=p.dpjp_key;
revoke all on aureka_quality.historical_record_candidates from public,anon,authenticated;
-- Only ready/validated historical source records are materialized. Never change validation status.
insert into aureka_quality.historical_episode_evidence(record_id,patient_id,admission_day,discharge_day)
select id,patient_index_id,admission_day,discharge_day from aureka_quality.historical_record_candidates where episode_state='source_unique' and status in ('ready','validated')
on conflict(record_id) do nothing;
insert into aureka_quality.historical_dpjp_evidence(record_id,staff_id,source_key_hash)
select id,staff_id,dpjp_hash from aureka_quality.historical_record_candidates where dpjp_state='source_exact' and status in ('ready','validated')
on conflict(record_id) do nothing;
-- Materialized evidence is accepted only while it still matches the live source.
create or replace view aureka_quality.historical_verified_evidence with (security_invoker=true) as
select c.id,c.room_id,c.profile_year,c.status,c.episode_state,c.dpjp_state,
 case when c.episode_state='source_unique' and e.patient_id=c.patient_index_id and e.admission_day=c.admission_day and e.discharge_day=c.discharge_day then e.episode_id end episode_id,
 case when c.dpjp_state='source_exact' and a.staff_id=c.staff_id and a.source_key_hash=c.dpjp_hash then a.staff_id end historical_staff_id,
 c.admission_day,c.discharge_day
from aureka_quality.historical_record_candidates c left join aureka_quality.historical_episode_evidence e on e.record_id=c.id left join aureka_quality.historical_dpjp_evidence a on a.record_id=c.id;
revoke all on aureka_quality.historical_verified_evidence from public,anon,authenticated;
create or replace function public.aureka_historical_reconciliation(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb; v_hr boolean;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false) or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or p_year is null or p_year not between 2000 and 2100 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses rekonsiliasi ditolak.' using errcode='42501';end if;
 v_hr:=coalesce(public.aureka_has_permission('hr.read.performance'),false);
 with s as materialized (select * from aureka_quality.historical_verified_evidence where profile_year=p_year and (p_room is null or room_id=p_room) and aureka_system.has_quality_room_access(room_id))
 select jsonb_build_object('year',p_year,'room_id',p_room,'records',count(*),'ready',count(*) filter(where status='ready'),'validated',count(*) filter(where status='validated'),
 'episode_verified',count(episode_id),'dpjp_verified',case when v_hr then count(historical_staff_id) end,
 'episode_states',(select coalesce(jsonb_agg(jsonb_build_object('state',episode_state,'count',n) order by episode_state),'[]') from (select episode_state,count(*) n from s group by 1) x),
 'dpjp_states',case when v_hr then (select coalesce(jsonb_agg(jsonb_build_object('state',dpjp_state,'count',n) order by dpjp_state),'[]') from (select dpjp_state,count(*) n from s group by 1) x) end)
 into v_result from s;
 return v_result;
end;
$f$;
revoke all on function public.aureka_historical_reconciliation(integer,bigint) from public,anon;
grant execute on function public.aureka_historical_reconciliation(integer,bigint) to authenticated;
