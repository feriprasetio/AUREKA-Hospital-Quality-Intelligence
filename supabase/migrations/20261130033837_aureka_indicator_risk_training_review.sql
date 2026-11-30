
create table aureka_quality.indicator_review_links(
 id uuid primary key default gen_random_uuid(),
 indicator_id uuid not null references aureka_quality.indicator_profiles(id) on delete restrict,
 profile_version integer not null,
 profile_snapshot jsonb not null,
 kind text not null check(kind in ('risk','training')),
 risk_id uuid references aureka_risk.risk_register(id) on delete restrict,
 rationale text not null check(length(btrim(rationale)) between 10 and 2000),
 status text not null default 'pending' check(status in ('pending','approved','rejected','withdrawn')),
 proposed_by uuid not null references auth.users(id),proposed_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id),reviewed_at timestamptz,
 withdrawn_by uuid references auth.users(id),withdrawn_at timestamptz,
 check((kind='risk' and risk_id is not null) or (kind='training' and risk_id is null)),
 check(reviewed_by is null or reviewed_by<>proposed_by)
);
create unique index indicator_review_risk_active on aureka_quality.indicator_review_links(indicator_id,profile_version,risk_id) where kind='risk' and status in ('pending','approved');
create unique index indicator_review_training_active on aureka_quality.indicator_review_links(indicator_id,profile_version) where kind='training' and status in ('pending','approved');
alter table aureka_quality.indicator_review_links enable row level security;
revoke all on aureka_quality.indicator_review_links from public,anon,authenticated,service_role;
create function aureka_quality.indicator_review_snapshot(p aureka_quality.indicator_profiles) returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('version',p.version,'year',p.profile_year,'room_id',p.room_id,'title',p.title,'unit',p.unit_of_measure,'target_operator',p.target_operator,'target_value',p.target_value,'target_text',p.target_text,'numerator',p.numerator_definition,'denominator',p.denominator_definition,'grain',p.measurement_grain,'schema',p.schema_json,'options',p.options_json)
$$;
revoke all on function aureka_quality.indicator_review_snapshot(aureka_quality.indicator_profiles) from public,anon,authenticated,service_role;
create function aureka_quality.indicator_review_allowed() returns boolean language sql stable security invoker set search_path='' as $$
 select auth.uid() is not null and coalesce(aureka_system.password_rotation_complete(),false) and coalesce(aureka_system.current_role_code(),'') in ('ADMIN','PMKP') and coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
$$;
revoke all on function aureka_quality.indicator_review_allowed() from public,anon,authenticated,service_role;
create function aureka_quality.indicator_review_has_evidence(p aureka_quality.indicator_profiles) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from aureka_quality.quality_records r join aureka_quality.quality_record_responses x on x.record_id=r.id and x.indicator_id=p.id where r.room_id=p.room_id and r.profile_year=p.profile_year and r.status='validated' and r.archived_at is null and x.review_status in ('classified','not_required'))
$$;
revoke all on function aureka_quality.indicator_review_has_evidence(aureka_quality.indicator_profiles) from public,anon,authenticated,service_role;
create function public.aureka_indicator_review_propose(p_indicator_id uuid,p_kind text,p_risk_id uuid,p_rationale text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p aureka_quality.indicator_profiles%rowtype; v uuid;
begin
 if not aureka_quality.indicator_review_allowed() then raise exception 'Akses kajian indikator ditolak.' using errcode='42501';end if;
 select * into p from aureka_quality.indicator_profiles where id=p_indicator_id and is_active and status='published' and aureka_system.has_quality_room_access(room_id) for share;
 if not found then raise exception 'Profil indikator tidak tersedia.' using errcode='42501';end if;
 if p_kind='risk' then
 if not coalesce(public.aureka_has_permission('risk.read'),false) or not exists(select 1 from aureka_risk.risk_register r where r.id=p_risk_id and aureka_system.can_access_room_or_global(r.unit_id) and r.status not in ('archived','inactive','cancelled','canceled','dibatalkan')) then raise exception 'Risiko tidak tersedia.' using errcode='42501';end if;
 if p.target_value is null or nullif(btrim(p.target_operator),'') is null then raise exception 'Target numerik profil belum tersedia.' using errcode='22023';end if;
 elsif p_kind='training' then
 if p_risk_id is not null or not coalesce(aureka_system.can_manage_education(),false) or not aureka_quality.indicator_review_has_evidence(p) then raise exception 'Kebutuhan pelatihan memerlukan bukti sumber tervalidasi dan akses pendidikan.' using errcode='22023';end if;
 else raise exception 'Jenis kajian tidak valid.' using errcode='22023';end if;
 if length(btrim(coalesce(p_rationale,''))) not between 10 and 2000 then raise exception 'Alasan kajian wajib diisi.' using errcode='22023';end if;
 insert into aureka_quality.indicator_review_links(indicator_id,profile_version,profile_snapshot,kind,risk_id,rationale,proposed_by) values(p.id,p.version,aureka_quality.indicator_review_snapshot(p),p_kind,p_risk_id,btrim(p_rationale),auth.uid()) returning id into v;
 perform aureka_governance.write_audit('propose','indicator_review',v::text,jsonb_build_object('indicator_id',p.id,'kind',p_kind));
 return v;
end;$$;
create function public.aureka_indicator_review_decide(p_id uuid,p_decision text) returns uuid language plpgsql security definer set search_path='' as $$
declare l aureka_quality.indicator_review_links%rowtype; p aureka_quality.indicator_profiles%rowtype;
begin
 if not aureka_quality.indicator_review_allowed() then raise exception 'Akses telaah ditolak.' using errcode='42501';end if;
 select x.* into l from aureka_quality.indicator_review_links x join aureka_quality.indicator_profiles i on i.id=x.indicator_id where x.id=p_id and aureka_system.has_quality_room_access(i.room_id) for update of x;
 if not found then raise exception 'Kajian tidak tersedia.' using errcode='42501';end if;
 if l.kind='risk' and (not coalesce(public.aureka_has_permission('risk.read'),false) or not exists(select 1 from aureka_risk.risk_register r where r.id=l.risk_id and aureka_system.can_access_room_or_global(r.unit_id))) or l.kind='training' and not coalesce(aureka_system.can_manage_education(),false) then raise exception 'Akses domain target ditolak.' using errcode='42501';end if;
 if p_decision='withdraw' and l.status in ('pending','approved') then
 update aureka_quality.indicator_review_links set status='withdrawn',withdrawn_by=auth.uid(),withdrawn_at=now() where id=l.id;
 elsif p_decision in ('approve','reject') and l.status='pending' and l.proposed_by<>auth.uid() then
 if p_decision='approve' then
 select * into p from aureka_quality.indicator_profiles where id=l.indicator_id and is_active and status='published' for share;
 if not found or l.profile_snapshot is distinct from aureka_quality.indicator_review_snapshot(p) or (l.kind='training' and not aureka_quality.indicator_review_has_evidence(p)) or (l.kind='risk' and not exists(select 1 from aureka_risk.risk_register r where r.id=l.risk_id and r.status not in ('archived','inactive','cancelled','canceled','dibatalkan'))) then raise exception 'Profil atau sumber kajian berubah.' using errcode='22023';end if;
 end if;
 update aureka_quality.indicator_review_links set status=case when p_decision='approve' then 'approved' else 'rejected' end,reviewed_by=auth.uid(),reviewed_at=now() where id=l.id;
 else raise exception 'Keputusan membutuhkan status dan reviewer berbeda.' using errcode='22023';end if;
 perform aureka_governance.write_audit(p_decision,'indicator_review',l.id::text,jsonb_build_object('indicator_id',l.indicator_id,'kind',l.kind));
 return l.id;
end;$$;
create function public.aureka_indicator_review_workspace(p_indicator_id uuid,p_search text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p aureka_quality.indicator_profiles%rowtype; v jsonb; risk_allowed boolean; training_allowed boolean;
begin
 if not aureka_quality.indicator_review_allowed() then raise exception 'Akses kajian ditolak.' using errcode='42501';end if;
 select * into p from aureka_quality.indicator_profiles where id=p_indicator_id and aureka_system.has_quality_room_access(room_id);
 if not found then raise exception 'Indikator tidak tersedia.' using errcode='42501';end if;
 risk_allowed:=coalesce(public.aureka_has_permission('risk.read'),false); training_allowed:=coalesce(aureka_system.can_manage_education(),false);
 with rows as materialized(select l.id,l.kind,l.profile_version,l.status,l.rationale,l.risk_id,case when l.kind='risk' then concat(r.risk_code,' · ',r.unit_name) end risk_label,
 (l.status='pending' and l.proposed_by<>auth.uid()) can_review,l.status in ('pending','approved') can_withdraw,
 l.profile_snapshot=aureka_quality.indicator_review_snapshot(p) and p.status='published' and p.is_active and (l.kind<>'risk' or r.status not in ('archived','inactive','cancelled','canceled','dibatalkan')) and (l.kind<>'training' or aureka_quality.indicator_review_has_evidence(p)) live
 from aureka_quality.indicator_review_links l left join aureka_risk.risk_register r on r.id=l.risk_id where l.indicator_id=p.id and ((l.kind='risk' and risk_allowed and r.id is not null and aureka_system.can_access_room_or_global(r.unit_id)) or (l.kind='training' and training_allowed))),
 risks as(select r.id,concat(r.risk_code,' · ',r.unit_name) label from aureka_risk.risk_register r where risk_allowed and aureka_system.can_access_room_or_global(r.unit_id) and r.status not in ('archived','inactive','cancelled','canceled','dibatalkan') and position(lower(btrim(coalesce(p_search,''))) in lower(concat(r.risk_code,' ',r.unit_name,' ',r.risk_event)))>0 order by r.risk_code,r.id limit 50)
 select jsonb_build_object('indicator_id',p.id,'version',p.version,'target_text',p.target_text,'risk_allowed',risk_allowed and p.is_active and p.status='published' and p.target_value is not null and nullif(btrim(p.target_operator),'') is not null,'training_allowed',training_allowed and p.is_active and p.status='published' and aureka_quality.indicator_review_has_evidence(p),'total',(select count(*) from rows),'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (select * from rows order by id limit 100) x),'[]'::jsonb),'risks',coalesce((select jsonb_agg(to_jsonb(r) order by r.label,r.id) from risks r),'[]'::jsonb)) into v;
 return v;
end;$$;
revoke all on function public.aureka_indicator_review_propose(uuid,text,uuid,text),public.aureka_indicator_review_decide(uuid,text),public.aureka_indicator_review_workspace(uuid,text) from public,anon;
grant execute on function public.aureka_indicator_review_propose(uuid,text,uuid,text),public.aureka_indicator_review_decide(uuid,text),public.aureka_indicator_review_workspace(uuid,text) to authenticated;
do $$ begin
 begin perform public.aureka_indicator_review_workspace('00000000-0000-0000-0000-000000000000','');raise exception 'Unauthorized review';exception when insufficient_privilege then null;end;
 if has_table_privilege('authenticated','aureka_quality.indicator_review_links','SELECT') or has_function_privilege('anon','public.aureka_indicator_review_workspace(uuid,text)','EXECUTE') then raise exception 'Unexpected grants';end if;
end;$$;

