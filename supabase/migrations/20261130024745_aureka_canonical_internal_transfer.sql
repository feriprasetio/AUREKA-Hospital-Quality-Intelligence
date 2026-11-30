
create table aureka_quality.canonical_unit_transfers(
 id uuid primary key default gen_random_uuid(),
 encounter_id uuid not null references aureka_quality.canonical_encounters(id),
 from_record_id uuid not null references aureka_quality.quality_records(id),
 to_record_id uuid not null references aureka_quality.quality_records(id),
 from_room_id bigint not null references public.master_rooms(id),
 to_room_id bigint not null references public.master_rooms(id),
 departed_at timestamp not null, arrived_at timestamp not null,
 reference_hash bytea not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','withdrawn')),
 proposed_by uuid not null references auth.users(id), proposed_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 withdrawn_by uuid references auth.users(id), withdrawn_at timestamptz,
 check(from_room_id<>to_room_id and from_record_id<>to_record_id and arrived_at>=departed_at),
 check(reviewed_by is null or reviewed_by<>proposed_by)
);
alter table aureka_quality.canonical_unit_transfers enable row level security;
revoke all on aureka_quality.canonical_unit_transfers from public,anon,authenticated,service_role;
create unique index canonical_transfer_active_reference on aureka_quality.canonical_unit_transfers(encounter_id,reference_hash) where status in ('pending','approved');
create unique index canonical_transfer_active_departure on aureka_quality.canonical_unit_transfers(encounter_id,departed_at) where status in ('pending','approved');
create view aureka_quality.live_canonical_unit_transfers with (security_invoker=true) as
 select t.* from aureka_quality.canonical_unit_transfers t
 join aureka_quality.approved_canonical_encounter_links f on f.record_id=t.from_record_id and f.encounter_id=t.encounter_id and f.room_id=t.from_room_id
 join aureka_quality.approved_canonical_encounter_links d on d.record_id=t.to_record_id and d.encounter_id=t.encounter_id and d.room_id=t.to_room_id
 where t.status='approved' and aureka_quality.clinical_event_time_valid(t.departed_at,t.arrived_at,f.admission_day,f.discharge_day,now() at time zone 'Asia/Pontianak');
revoke all on aureka_quality.live_canonical_unit_transfers from public,anon,authenticated,service_role;
create function public.aureka_transfer_propose(p_from_record uuid,p_to_record uuid,p_departed timestamp,p_arrived timestamp,p_reference text)
returns uuid language plpgsql security definer set search_path='' as $$
declare f record; d record; v uuid;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses transfer ditolak.' using errcode='42501';end if;
 select * into f from aureka_quality.approved_canonical_encounter_links where record_id=p_from_record and aureka_system.has_quality_room_access(room_id);
 if not found then raise exception 'Unit asal tidak tersedia.' using errcode='42501';end if;
 select * into d from aureka_quality.approved_canonical_encounter_links where record_id=p_to_record and encounter_id=f.encounter_id and room_id<>f.room_id and aureka_system.has_quality_room_access(room_id);
 if not found then raise exception 'Unit tujuan harus tertaut ke encounter yang sama.' using errcode='42501';end if;
 if p_arrived is null or not aureka_quality.clinical_event_time_valid(p_departed,p_arrived,f.admission_day,f.discharge_day,now() at time zone 'Asia/Pontianak') or p_reference is null or length(btrim(p_reference)) not between 4 and 128 then raise exception 'Waktu atau referensi transfer tidak valid.' using errcode='22023';end if;
 insert into aureka_quality.canonical_unit_transfers(encounter_id,from_record_id,to_record_id,from_room_id,to_room_id,departed_at,arrived_at,reference_hash,proposed_by)
 values(f.encounter_id,p_from_record,p_to_record,f.room_id,d.room_id,p_departed,p_arrived,extensions.digest(convert_to('TRANSFER:'||btrim(p_reference),'UTF8'),'sha256'),auth.uid()) returning id into v;
 return v;
end;$$;
create function public.aureka_transfer_review(p_id uuid,p_decision text,p_reference text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare t aureka_quality.canonical_unit_transfers%rowtype; f record;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses telaah transfer ditolak.' using errcode='42501';end if;
 select * into t from aureka_quality.canonical_unit_transfers where id=p_id and aureka_system.has_quality_room_access(from_room_id) and aureka_system.has_quality_room_access(to_room_id) for update;
 if not found then raise exception 'Transfer tidak tersedia.' using errcode='42501';end if;
 if p_decision='withdraw' and t.status in ('pending','approved') then
 update aureka_quality.canonical_unit_transfers set status='withdrawn',withdrawn_by=auth.uid(),withdrawn_at=now() where id=p_id;
 elsif p_decision in ('approve','reject') and t.status='pending' and t.proposed_by<>auth.uid() then
 if p_decision='approve' then
 perform 1 from aureka_quality.canonical_encounters where id=t.encounter_id for update;
 select * into f from aureka_quality.approved_canonical_encounter_links where record_id=t.from_record_id and encounter_id=t.encounter_id and room_id=t.from_room_id;
 if not found or not exists(select 1 from aureka_quality.approved_canonical_encounter_links where record_id=t.to_record_id and encounter_id=t.encounter_id and room_id=t.to_room_id) or p_reference is null or t.reference_hash is distinct from extensions.digest(convert_to('TRANSFER:'||btrim(p_reference),'UTF8'),'sha256') or not aureka_quality.clinical_event_time_valid(t.departed_at,t.arrived_at,f.admission_day,f.discharge_day,now() at time zone 'Asia/Pontianak') then raise exception 'Bukti transfer tidak lagi valid.' using errcode='22023';end if;
 if exists(select 1 from aureka_quality.canonical_unit_transfers x where x.encounter_id=t.encounter_id and x.status='approved' and x.id<>t.id and x.departed_at<t.arrived_at and t.departed_at<x.arrived_at) then raise exception 'Interval transfer bertumpang tindih.' using errcode='22023';end if;
 end if;
 update aureka_quality.canonical_unit_transfers set status=case when p_decision='approve' then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=p_id;
 else raise exception 'Status atau reviewer tidak sesuai.' using errcode='22023';end if;
 return p_id;
end;$$;
create function public.aureka_transfer_list(p_record_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare f record; v jsonb;
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses riwayat transfer ditolak.' using errcode='42501';end if;
 select * into f from aureka_quality.approved_canonical_encounter_links where record_id=p_record_id and aureka_system.has_quality_room_access(room_id);
 if not found then raise exception 'Encounter tidak tersedia.' using errcode='42501';end if;
 with candidates as(select distinct on(l.room_id) l.record_id,l.room_id,m.name from aureka_quality.approved_canonical_encounter_links l join public.master_rooms m on m.id=l.room_id where l.encounter_id=f.encounter_id and l.room_id<>f.room_id and aureka_system.has_quality_room_access(l.room_id) order by l.room_id,l.record_id),
 rows as materialized(select t.id,a.name origin,b.name destination,t.departed_at,t.arrived_at,t.status,
 (t.status='pending' and t.proposed_by<>auth.uid()) can_review,t.status in ('pending','approved') can_withdraw,
 exists(select 1 from aureka_quality.live_canonical_unit_transfers l where l.id=t.id) live
 from aureka_quality.canonical_unit_transfers t join public.master_rooms a on a.id=t.from_room_id join public.master_rooms b on b.id=t.to_room_id
 where t.encounter_id=f.encounter_id and aureka_system.has_quality_room_access(t.from_room_id) and aureka_system.has_quality_room_access(t.to_room_id))
 select jsonb_build_object('record_id',p_record_id,'encounter_id',f.encounter_id,'candidates',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from candidates c),'[]'::jsonb),'total',(select count(*) from rows),'rows',coalesce((select jsonb_agg(to_jsonb(q) order by q.departed_at,q.id) from (select * from rows order by departed_at,id limit 100) q),'[]'::jsonb)) into v;
 return v;
end;$$;
create function public.aureka_transfer_summary(p_year integer,p_room bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 if not aureka_quality.encounter_review_allowed() or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false) or p_year is null or p_year not between 2000 and 2100 or (p_room is not null and not aureka_system.has_quality_room_access(p_room)) then raise exception 'Akses agregat transfer ditolak.' using errcode='42501';end if;
 with scoped as(select t.*,extract(epoch from arrived_at-departed_at)/60 minutes from aureka_quality.live_canonical_unit_transfers t where extract(year from departed_at)=p_year and aureka_system.has_quality_room_access(from_room_id) and aureka_system.has_quality_room_access(to_room_id) and (p_room is null or p_room in (from_room_id,to_room_id)))
 select jsonb_build_object('year',p_year,'room_id',p_room,'transfers',count(*),'encounters',count(distinct encounter_id),'mean_minutes',case when count(*)>=5 then round(avg(minutes),2) end,'median_minutes',case when count(*)>=5 then round(percentile_cont(.5) within group(order by minutes)::numeric,2) end) into v from scoped;
 return v;
end;$$;
revoke all on function public.aureka_transfer_propose(uuid,uuid,timestamp,timestamp,text),public.aureka_transfer_review(uuid,text,text),public.aureka_transfer_list(uuid),public.aureka_transfer_summary(integer,bigint) from public,anon;
grant execute on function public.aureka_transfer_propose(uuid,uuid,timestamp,timestamp,text),public.aureka_transfer_review(uuid,text,text),public.aureka_transfer_list(uuid),public.aureka_transfer_summary(integer,bigint) to authenticated;
do $$ begin
 begin perform public.aureka_transfer_summary(2026,null);raise exception 'unexpected access';exception when insufficient_privilege then null;end;
 begin perform public.aureka_transfer_list('00000000-0000-0000-0000-000000000000');raise exception 'unexpected access';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_quality.canonical_unit_transfers','SELECT') or has_function_privilege('anon','public.aureka_transfer_summary(integer,bigint)','EXECUTE') then raise exception 'unexpected grants';end if;
end;$$;

