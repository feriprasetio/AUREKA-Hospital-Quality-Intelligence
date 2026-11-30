
create table aureka_quality.canonical_clinical_events (
 id uuid primary key default gen_random_uuid(),
 encounter_id uuid not null references aureka_quality.canonical_encounters(id) on delete restrict,
 source_record_id uuid not null references aureka_quality.quality_records(id) on delete restrict,
 room_id bigint not null references public.master_rooms(id),
 kind text not null check(kind in ('visite','discharge','laboratory','radiology','pharmacy')),
 started_at timestamp not null,
 ended_at timestamp,
 staff_id uuid references aureka_quality.staff_directory(id) on delete restrict,
 reference_hash bytea not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','withdrawn')),
 proposed_by uuid not null references auth.users(id), proposed_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 withdrawn_by uuid references auth.users(id), withdrawn_at timestamptz,
 check((kind='visite' and ended_at is null and staff_id is not null) or (kind<>'visite' and ended_at is not null and ended_at>=started_at and staff_id is null)),
 check(reviewed_by is null or reviewed_by<>proposed_by)
);
create unique index canonical_clinical_events_active_reference on aureka_quality.canonical_clinical_events(encounter_id,kind,reference_hash) where status in ('pending','approved');
create index canonical_clinical_events_scope on aureka_quality.canonical_clinical_events(room_id,started_at) where status='approved';
alter table aureka_quality.canonical_clinical_events enable row level security;
revoke all on aureka_quality.canonical_clinical_events from public,anon,authenticated,service_role;
create or replace function aureka_quality.clinical_event_time_valid(p_start timestamp,p_end timestamp,p_admit date,p_discharge date,p_now timestamp)
returns boolean language sql immutable security invoker set search_path='' as $$
 select coalesce(p_start::date between p_admit and p_discharge and p_start<=p_now and (p_end is null or (p_end>=p_start and p_end::date between p_admit and p_discharge and p_end<=p_now)),false)
$$;
revoke all on function aureka_quality.clinical_event_time_valid(timestamp,timestamp,date,date,timestamp) from public,anon,authenticated,service_role;
create or replace function public.aureka_clinical_event_propose(p_record_id uuid,p_kind text,p_started_at timestamp,p_ended_at timestamp,p_staff_code text,p_reference text)
returns uuid language plpgsql security definer set search_path='' as $$
declare l record; v_staff uuid; v_id uuid;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses pencatatan kejadian ditolak.' using errcode='42501';end if;
 select x.* into l from aureka_quality.approved_canonical_encounter_links x where x.record_id=p_record_id and aureka_system.has_quality_room_access(x.room_id);
 if not found then raise exception 'Encounter disetujui tidak tersedia.' using errcode='42501';end if;
 if p_kind is null or p_kind not in ('visite','discharge','laboratory','radiology','pharmacy') or p_reference is null or length(btrim(p_reference)) not between 4 and 128
 or not aureka_quality.clinical_event_time_valid(p_started_at,p_ended_at,l.admission_day,l.discharge_day,now() at time zone 'Asia/Pontianak')
 then raise exception 'Referensi dan waktu aktual dalam episode wajib valid.' using errcode='22023';end if;
 if p_kind='visite' then
  if p_ended_at is not null or not coalesce(public.aureka_has_permission('hr.read.performance'),false) then raise exception 'Atribusi dokter visite tidak tersedia.' using errcode='42501';end if;
  select d.id into v_staff from aureka_quality.staff_directory d where d.employee_code=btrim(p_staff_code) and d.directory_status='available' and d.profession_group in ('Dokter','Dokter gigi');
  if not found then raise exception 'Kode dokter aktif tidak ditemukan.' using errcode='22023';end if;
 elsif p_ended_at is null or nullif(btrim(p_staff_code),'') is not null or (p_kind='discharge' and p_ended_at::date<>l.discharge_day) then raise exception 'Pasangan waktu aktual tidak sesuai jenis kejadian.' using errcode='22023';end if;
 insert into aureka_quality.canonical_clinical_events(encounter_id,source_record_id,room_id,kind,started_at,ended_at,staff_id,reference_hash,proposed_by)
 values(l.encounter_id,p_record_id,l.room_id,p_kind,p_started_at,p_ended_at,v_staff,extensions.digest(convert_to('CLINICAL_EVENT:'||btrim(p_reference),'UTF8'),'sha256'),auth.uid()) returning id into v_id;
 return v_id;
end;$$;
revoke all on function public.aureka_clinical_event_propose(uuid,text,timestamp,timestamp,text,text) from public,anon;
grant execute on function public.aureka_clinical_event_propose(uuid,text,timestamp,timestamp,text,text) to authenticated;
create or replace function public.aureka_clinical_event_review(p_event_id uuid,p_decision text,p_reference text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare e aureka_quality.canonical_clinical_events%rowtype; l record;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses telaah kejadian ditolak.' using errcode='42501';end if;
 select x.* into e from aureka_quality.canonical_clinical_events x where x.id=p_event_id and aureka_system.has_quality_room_access(x.room_id) for update;
 if not found then raise exception 'Kejadian tidak tersedia.' using errcode='42501';end if;
 if e.kind='visite' and not coalesce(public.aureka_has_permission('hr.read.performance'),false) then raise exception 'Atribusi dokter tidak tersedia.' using errcode='42501';end if;
 if p_decision='withdraw' and e.status in ('pending','approved') then
 update aureka_quality.canonical_clinical_events set status='withdrawn',withdrawn_by=auth.uid(),withdrawn_at=now() where id=e.id;
 elsif p_decision in ('approve','reject') and e.status='pending' and e.proposed_by<>auth.uid() then
 if p_decision='approve' then
 select x.* into l from aureka_quality.approved_canonical_encounter_links x where x.record_id=e.source_record_id and x.encounter_id=e.encounter_id and x.room_id=e.room_id;
 if not found or p_reference is null or e.reference_hash is distinct from extensions.digest(convert_to('CLINICAL_EVENT:'||btrim(p_reference),'UTF8'),'sha256') or not aureka_quality.clinical_event_time_valid(e.started_at,e.ended_at,l.admission_day,l.discharge_day,now() at time zone 'Asia/Pontianak') then raise exception 'Sumber kejadian atau referensi berubah.' using errcode='22023';end if;
 end if;
 update aureka_quality.canonical_clinical_events set status=case when p_decision='approve' then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=e.id;
 else raise exception 'Keputusan memerlukan status dan reviewer yang sesuai.' using errcode='22023';end if;
 return e.id;
end;$$;
revoke all on function public.aureka_clinical_event_review(uuid,text,text) from public,anon;
grant execute on function public.aureka_clinical_event_review(uuid,text,text) to authenticated;
create or replace function public.aureka_clinical_event_list(p_record_id uuid,p_room bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare l record; v jsonb;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses kejadian ditolak.' using errcode='42501';end if;
 select x.* into l from aureka_quality.approved_canonical_encounter_links x where x.record_id=p_record_id and aureka_system.has_quality_room_access(x.room_id) and (p_room is null or x.room_id=p_room);
 if not found then raise exception 'Encounter tidak tersedia.' using errcode='42501';end if;
 with rows as materialized(
 select e.id,e.kind,e.started_at,e.ended_at,m.name unit,e.status, d.display_name staff_name,d.employee_code staff_code,
 (e.status='pending' and e.proposed_by<>auth.uid() and x.record_id is not null) can_review,(e.status in ('pending','approved')) can_withdraw,
 (x.record_id is not null) live
 from aureka_quality.canonical_clinical_events e join public.master_rooms m on m.id=e.room_id left join aureka_quality.staff_directory d on d.id=e.staff_id
 left join aureka_quality.approved_canonical_encounter_links x on x.record_id=e.source_record_id and x.encounter_id=e.encounter_id and x.room_id=e.room_id
 where e.encounter_id=l.encounter_id and aureka_system.has_quality_room_access(e.room_id) and (p_room is null or e.room_id=p_room) and (e.kind<>'visite' or coalesce(public.aureka_has_permission('hr.read.performance'),false))
 )
 select jsonb_build_object('record_id',p_record_id,'encounter_id',l.encounter_id,'total',(select count(*) from rows),'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.started_at desc,q.id) from (select * from rows order by started_at desc,id limit 100) q),'[]'::jsonb)) into v;
 return v;
end;$$;
revoke all on function public.aureka_clinical_event_list(uuid,bigint) from public,anon;
grant execute on function public.aureka_clinical_event_list(uuid,bigint) to authenticated;
create or replace function public.aureka_clinical_event_summary(p_year integer,p_room bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb; v_named boolean;
begin
 if not aureka_quality.encounter_review_allowed() or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) or p_year is null or p_year not between 2000 and 2100 or (p_room is not null and not aureka_system.has_quality_room_access(p_room)) then raise exception 'Akses agregat kejadian ditolak.' using errcode='42501';end if;
 v_named:=coalesce(public.aureka_has_permission('hr.read.performance'),false);
 with events as materialized(
 select e.*, extract(epoch from e.ended_at-e.started_at)/60 minutes
 from aureka_quality.canonical_clinical_events e join aureka_quality.approved_canonical_encounter_links l on l.record_id=e.source_record_id and l.encounter_id=e.encounter_id and l.room_id=e.room_id
 where e.status='approved' and extract(year from e.started_at)=p_year and aureka_system.has_quality_room_access(e.room_id) and (p_room is null or e.room_id=p_room)
 ), kinds as(
 select kind,count(*) n,case when count(minutes)>=5 then round(avg(minutes),2) end mean_minutes,case when count(minutes)>=5 then round(percentile_cont(.5) within group(order by minutes)::numeric,2) end median_minutes from events group by kind
 ), doctors as(
 select e.staff_id,d.display_name name,count(*) n,count(*) filter(where e.started_at::time<time '14:00' and e.started_at::time>=time '06:00') morning,
 count(*) filter(where e.started_at::time>=time '14:00') after_14,
 count(*) filter(where e.started_at::time<time '06:00') before_06
 from events e join aureka_quality.staff_directory d on d.id=e.staff_id where e.kind='visite' and v_named group by e.staff_id,d.display_name having count(*)>=5
 )
 select jsonb_build_object('year',p_year,'room_id',p_room,'basis','reviewed_actual_event_observations_v1','kinds',coalesce((select jsonb_agg(to_jsonb(k) order by k.kind) from kinds k),'[]'::jsonb),'doctors',coalesce((select jsonb_agg(to_jsonb(d) order by d.name,d.staff_id) from doctors d),'[]'::jsonb),'named_allowed',v_named) into v;
 return v;
end;$$;
revoke all on function public.aureka_clinical_event_summary(integer,bigint) from public,anon;
grant execute on function public.aureka_clinical_event_summary(integer,bigint) to authenticated;
do $test$ begin
 if not aureka_quality.clinical_event_time_valid(timestamp '2026-01-01 08:00',timestamp '2026-01-02 08:00',date '2026-01-01',date '2026-01-02',timestamp '2026-01-03') or aureka_quality.clinical_event_time_valid(timestamp '2026-01-02 08:00',timestamp '2026-01-01 08:00',date '2026-01-01',date '2026-01-02',timestamp '2026-01-03') or aureka_quality.clinical_event_time_valid(timestamp '2026-01-03 08:00',null,date '2026-01-01',date '2026-01-02',timestamp '2026-01-03') then raise exception 'Time validity regression';end if;
 begin perform public.aureka_clinical_event_summary(2026,null);raise exception 'unauthorized summary';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_quality.canonical_clinical_events','SELECT') or has_function_privilege('anon','public.aureka_clinical_event_summary(integer,bigint)','EXECUTE') then raise exception 'unexpected grants';end if;
end;$test$;

