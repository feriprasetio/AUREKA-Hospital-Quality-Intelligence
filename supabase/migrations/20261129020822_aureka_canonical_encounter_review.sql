
-- Canonical encounter linkage: human-attested SIMRS reference, never inferred from name or dates alone.
create table if not exists aureka_quality.canonical_encounters (
 id uuid primary key default gen_random_uuid(),
 reference_hash bytea not null unique check(octet_length(reference_hash)=32),
 patient_id uuid not null,
 admission_day date not null,
 discharge_day date not null check(discharge_day>=admission_day),
 created_by uuid not null,
 created_at timestamptz not null default now()
);
create table if not exists aureka_quality.canonical_encounter_links (
 id uuid primary key default gen_random_uuid(),
 encounter_id uuid not null references aureka_quality.canonical_encounters(id) on delete restrict,
 record_id uuid not null references aureka_quality.quality_records(id) on delete restrict,
 status text not null default 'pending' check(status in ('pending','approved','rejected','withdrawn')),
 proposed_by uuid not null, proposed_at timestamptz not null default now(),
 reviewed_by uuid, reviewed_at timestamptz, withdrawn_by uuid, withdrawn_at timestamptz,
 check(reviewed_by is null or reviewed_by<>proposed_by),
 check((status='pending' and reviewed_by is null and reviewed_at is null) or (status<>'pending' and reviewed_by is not null and reviewed_at is not null)),
 check((status='withdrawn')=(withdrawn_by is not null and withdrawn_at is not null))
);
create unique index if not exists canonical_encounter_one_active_record on aureka_quality.canonical_encounter_links(record_id) where status in ('pending','approved');
create index if not exists canonical_encounter_link_encounter_idx on aureka_quality.canonical_encounter_links(encounter_id);
alter table aureka_quality.canonical_encounters enable row level security;
alter table aureka_quality.canonical_encounter_links enable row level security;
revoke all on aureka_quality.canonical_encounters,aureka_quality.canonical_encounter_links from public,anon,authenticated;

create or replace function aureka_quality.encounter_review_allowed()
returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null
 and coalesce(aureka_system.password_rotation_complete(),false)
 and coalesce(aureka_system.current_role_code() in ('ADMIN','PMKP'),false)
 and coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
 and coalesce(public.aureka_has_permission('patient.read.quality_profile'),false)
 and coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
$$;
revoke all on function aureka_quality.encounter_review_allowed() from public,anon,authenticated;

create or replace function aureka_quality.encounter_reference_hash(p_reference text)
returns bytea language plpgsql immutable security invoker set search_path='' as $$
begin
 if p_reference is null or btrim(p_reference) !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{2,127}$' then
  raise exception 'Referensi encounter SIMRS tidak sesuai format.' using errcode='22023';
 end if;
 return pg_catalog.sha256(pg_catalog.convert_to('SIMRS:'||btrim(p_reference),'UTF8'));
end;
$$;
revoke all on function aureka_quality.encounter_reference_hash(text) from public,anon,authenticated;

-- No direct table access; only exact same patient and source dates can be attested.
create or replace function public.aureka_encounter_review_state(p_record_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_source record; v_link record; v_can boolean; v_live boolean:=false;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
 or not coalesce(public.aureka_has_permission('patient.read.quality_profile'),false)
 or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 then raise exception 'Akses encounter ditolak.' using errcode='42501';end if;
 select c.* into v_source from aureka_quality.historical_record_candidates c where c.id=p_record_id
 and aureka_system.has_quality_room_access(c.room_id);
 if not found then raise exception 'Record encounter tidak tersedia.' using errcode='42501';end if;
 v_can:=aureka_quality.encounter_review_allowed();
 select l.id,l.status,l.proposed_by,e.id as encounter_id,e.patient_id,e.admission_day,e.discharge_day into v_link
 from aureka_quality.canonical_encounter_links l join aureka_quality.canonical_encounters e on e.id=l.encounter_id
 where l.record_id=p_record_id and l.status in ('pending','approved');
 if found then
 v_live:=coalesce(v_source.episode_state in ('source_unique','repeated_key') and v_source.status='validated'
 and v_link.patient_id=v_source.patient_index_id and v_link.admission_day=v_source.admission_day and v_link.discharge_day=v_source.discharge_day,false);
 end if;
 return jsonb_build_object('record_id',p_record_id,'source_state',v_source.episode_state,
 'admission_day',v_source.admission_day,'discharge_day',v_source.discharge_day,
 'eligible',coalesce(v_source.status='validated' and v_source.episode_state in ('source_unique','repeated_key'),false),
 'status',case when v_link.id is null then 'unlinked' when not v_live then 'stale' else v_link.status end,
 'canonical_id',case when v_live and v_link.status='approved' then v_link.encounter_id end,
 'can_propose',v_can and coalesce(aureka_system.is_superadmin(),false) and v_link.id is null,
 'can_review',v_can and v_live and v_link.status='pending' and v_link.proposed_by<>auth.uid(),
 'can_close',v_can and v_link.id is not null and (v_link.status='approved' or v_link.proposed_by=auth.uid() or not v_live));
end;
$$;

create or replace function public.aureka_propose_canonical_encounter(p_record_id uuid,p_reference text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_source record; v_encounter record; v_hash bytea;
begin
 if not aureka_quality.encounter_review_allowed() or not coalesce(aureka_system.is_superadmin(),false) then raise exception 'Superadmin dengan akses klinis diperlukan.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(775021,0);
 perform 1 from aureka_quality.quality_records r where r.id=p_record_id and aureka_system.has_quality_room_access(r.room_id) for update;
 if not found then raise exception 'Record encounter tidak tersedia.' using errcode='42501';end if;
 select c.* into v_source from aureka_quality.historical_record_candidates c where c.id=p_record_id;
 if not found or v_source.status is distinct from 'validated' or v_source.episode_state not in ('source_unique','repeated_key') then raise exception 'Identitas atau tanggal sumber belum memenuhi syarat.' using errcode='22023';end if;
 v_hash:=aureka_quality.encounter_reference_hash(p_reference);
 select * into v_encounter from aureka_quality.canonical_encounters where reference_hash=v_hash;
 if found then
  if v_encounter.patient_id is distinct from v_source.patient_index_id or v_encounter.admission_day is distinct from v_source.admission_day or v_encounter.discharge_day is distinct from v_source.discharge_day then
   raise exception 'Referensi encounter konflik. Rekonsiliasi sumber terlebih dahulu.' using errcode='22023';
  end if;
 else
  insert into aureka_quality.canonical_encounters(reference_hash,patient_id,admission_day,discharge_day,created_by)
  values(v_hash,v_source.patient_index_id,v_source.admission_day,v_source.discharge_day,auth.uid()) returning * into v_encounter;
 end if;
 if exists(select 1 from aureka_quality.canonical_encounter_links where record_id=p_record_id and status in ('pending','approved')) then raise exception 'Record sudah memiliki usulan atau link aktif.' using errcode='22023';end if;
 insert into aureka_quality.canonical_encounter_links(encounter_id,record_id,proposed_by) values(v_encounter.id,p_record_id,auth.uid());
 return jsonb_build_object('record_id',p_record_id,'status','pending');
end;
$$;

create or replace function public.aureka_decide_canonical_encounter(p_record_id uuid,p_decision text,p_reference text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_source record; v_link record; v_actor uuid:=auth.uid();
begin
 if not aureka_quality.encounter_review_allowed() then raise exception 'Akses review encounter ditolak.' using errcode='42501';end if;
 if p_decision is null or p_decision not in ('approve','reject','withdraw') then raise exception 'Keputusan tidak valid.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(775021,0);
 perform 1 from aureka_quality.quality_records r where r.id=p_record_id and aureka_system.has_quality_room_access(r.room_id) for update;
 if not found then raise exception 'Record encounter tidak tersedia.' using errcode='42501';end if;
 select l.*,e.reference_hash,e.patient_id,e.admission_day,e.discharge_day into v_link
 from aureka_quality.canonical_encounter_links l join aureka_quality.canonical_encounters e on e.id=l.encounter_id
 where l.record_id=p_record_id and l.status in ('pending','approved') for update of l;
 if not found then raise exception 'Link aktif tidak tersedia.' using errcode='22023';end if;
 if p_decision='approve' then
  if v_link.status<>'pending' or v_link.proposed_by=v_actor then raise exception 'Penyetuju harus berbeda dari pengusul.' using errcode='42501';end if;
  select c.* into v_source from aureka_quality.historical_record_candidates c where c.id=p_record_id;
  if not found or v_source.status is distinct from 'validated' or v_source.episode_state not in ('source_unique','repeated_key')
  or v_link.patient_id is distinct from v_source.patient_index_id or v_link.admission_day is distinct from v_source.admission_day or v_link.discharge_day is distinct from v_source.discharge_day
  or v_link.reference_hash is distinct from aureka_quality.encounter_reference_hash(p_reference)
  then raise exception 'Referensi atau bukti sumber tidak cocok; persetujuan ditolak.' using errcode='22023';end if;
  update aureka_quality.canonical_encounter_links set status='approved',reviewed_by=v_actor,reviewed_at=now() where id=v_link.id;
  return jsonb_build_object('record_id',p_record_id,'status','approved');
 elsif p_decision='reject' then
  if v_link.status<>'pending' or v_link.proposed_by=v_actor then raise exception 'Penolakan memerlukan reviewer berbeda.' using errcode='42501';end if;
  update aureka_quality.canonical_encounter_links set status='rejected',reviewed_by=v_actor,reviewed_at=now() where id=v_link.id;
  return jsonb_build_object('record_id',p_record_id,'status','rejected');
 else
  if v_link.status<>'approved' then raise exception 'Hanya link yang disetujui dapat ditarik.' using errcode='22023';end if;
  update aureka_quality.canonical_encounter_links set status='withdrawn',withdrawn_by=v_actor,withdrawn_at=now() where id=v_link.id;
  return jsonb_build_object('record_id',p_record_id,'status','withdrawn');
 end if;
end;
$$;
revoke all on function public.aureka_encounter_review_state(uuid),public.aureka_propose_canonical_encounter(uuid,text),public.aureka_decide_canonical_encounter(uuid,text,text) from public,anon;
grant execute on function public.aureka_encounter_review_state(uuid),public.aureka_propose_canonical_encounter(uuid,text),public.aureka_decide_canonical_encounter(uuid,text,text) to authenticated;
comment on table aureka_quality.canonical_encounters is 'Human-attested SIMRS identifier hashes. Canonical link is usable only after independent approval and live source validation. No automatic deduplication.';
-- Safe analytic join contract. Private; do not expose as API or replace existing record-grain metrics.
create or replace view aureka_quality.approved_canonical_encounter_links with (security_invoker=true) as
select l.record_id,e.id encounter_id,c.room_id,c.profile_year,e.patient_id,e.admission_day,e.discharge_day,l.reviewed_at
from aureka_quality.canonical_encounter_links l join aureka_quality.canonical_encounters e on e.id=l.encounter_id
join aureka_quality.historical_record_candidates c on c.id=l.record_id
where l.status='approved' and c.status='validated' and c.episode_state in ('source_unique','repeated_key')
and c.patient_index_id=e.patient_id and c.admission_day=e.admission_day and c.discharge_day=e.discharge_day;
revoke all on aureka_quality.approved_canonical_encounter_links from public,anon,authenticated;
do $$begin
 if aureka_quality.encounter_reference_hash('SIMRS-TEST-01')=aureka_quality.encounter_reference_hash('SIMRS-TEST-02') then raise exception 'hash regression';end if;
 if aureka_quality.encounter_reference_hash(' SIMRS-TEST-01 ' )<>aureka_quality.encounter_reference_hash('SIMRS-TEST-01') then raise exception 'hash trimming regression';end if;
end;$$;

