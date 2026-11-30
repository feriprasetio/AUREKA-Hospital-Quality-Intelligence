-- Exact response normalization is a separate operation from clinical approval.
-- Preserve the original source and never infer a code for blanks or conflicts.
create or replace view aureka_quality.superadmin_exact_response_candidates with (security_invoker=true) as
with source as (
 select rr.id response_id,rr.record_id,rr.indicator_id,rr.response_label,rr.response_code,
 rr.updated_at response_updated_at,r.updated_at record_updated_at,ip.updated_at profile_updated_at,
 r.room_id,r.profile_year,ip.code profile_code,
 coalesce(nullif(btrim(rr.raw_value->>'source_value'),''),nullif(btrim(rr.response_label),'')) source_label,
 nullif(btrim(rr.raw_value->>'source_code'),'') source_code,
 coalesce(rr.raw_value,'{}'::jsonb) raw,
 coalesce(r.core_data->'indicator_values'->ip.code,'{}'::jsonb) embedded,
 ip.options_json
 from aureka_quality.quality_record_responses rr
 join aureka_quality.quality_records r on r.id=rr.record_id
 join aureka_quality.indicator_profiles ip on ip.id=rr.indicator_id and ip.room_id=r.room_id and ip.profile_year=r.profile_year and ip.measurement_grain=r.measurement_grain
 where rr.review_status='pending' and r.archived_at is null and r.status in ('ready','draft','reopened')
 and ip.status='published' and ip.is_active
 and (rr.raw_value is null or jsonb_typeof(rr.raw_value)='object')
 and (r.core_data->'indicator_values' is null or jsonb_typeof(r.core_data->'indicator_values')='object')
 and (r.core_data->'indicator_values'->ip.code is null or jsonb_typeof(r.core_data->'indicator_values'->ip.code)='object')
 and (select count(*) from aureka_quality.indicator_profiles p where p.room_id=ip.room_id and p.profile_year=ip.profile_year and p.code=ip.code and p.is_active and p.status='published')=1
), matched as (
 select s.*,x.target_label,x.target_code,x.n
 from source s cross join lateral (
 select count(*) n,min(o->>'label') target_label,min(o->>'code') target_code
 from jsonb_array_elements(case when jsonb_typeof(s.options_json)='array' then s.options_json else '[]'::jsonb end) o
 where o->>'code' ~ '^[1-3]$'
 and aureka_quality.quality_reconciliation_normalize_label(s.source_label)=aureka_quality.quality_reconciliation_normalize_label(o->>'label')
 ) x
 where s.source_label is not null
)
select m.response_id,m.record_id,m.indicator_id,m.room_id,m.profile_year,m.profile_code,
 m.source_label,m.source_code,m.target_label,m.target_code::smallint target_code,
 m.response_updated_at,m.record_updated_at,m.profile_updated_at,m.response_label,m.response_code,m.raw,m.embedded
from matched m
where m.n=1 and m.target_label is not null and m.target_code ~ '^[1-3]$'
and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(m.options_json)='array' then m.options_json else '[]'::jsonb end) o
 where o->>'label'=m.target_label and o->>'code'=m.target_code and coalesce(o->>'review_required','false')='false')
and coalesce(m.raw->>'review_required','false')='false' and coalesce(m.embedded->>'review_required','false')='false'
and coalesce(m.raw->>'mapping_status','mapped')='mapped' and coalesce(m.embedded->>'mapping_status','mapped')='mapped'
and (m.response_code is null or m.response_code::text=m.target_code)
and not exists(select 1 from unnest(array[m.source_code,m.raw->>'code',m.embedded->>'code',m.embedded->>'source_code']) u(v)
 where nullif(btrim(v),'') is not null and btrim(v)<>m.target_code)
and not exists(select 1 from unnest(array[m.response_label,m.raw->>'answer',m.embedded->>'answer',m.embedded->>'source_value']) u(v)
 where nullif(btrim(v),'') is not null and aureka_quality.quality_reconciliation_normalize_label(v) is distinct from aureka_quality.quality_reconciliation_normalize_label(m.target_label));
revoke all on aureka_quality.superadmin_exact_response_candidates from public,anon,authenticated;
create or replace function public.aureka_superadmin_exact_reconciliation_preview(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.is_superadmin(),false) or not coalesce(aureka_system.password_rotation_complete(),false)
 or p_year is null or p_year not between 2000 and 2100 or (p_room is not null and not aureka_system.has_quality_room_access(p_room))
 then raise exception 'Akses rekonsiliasi otomatis ditolak.' using errcode='42501';end if;
 with s as materialized(select * from aureka_quality.superadmin_exact_response_candidates where profile_year=p_year and (p_room is null or room_id=p_room) and aureka_system.has_quality_room_access(room_id))
 select jsonb_build_object('year',p_year,'room_id',p_room,'eligible_responses',count(*),'eligible_records',count(distinct record_id)) into result from s;
 return result;
end;
$f$;
create or replace function public.aureka_superadmin_exact_reconciliation_batch(p_year integer,p_room bigint,p_limit integer default 100,p_reason text default null)
returns jsonb language plpgsql security definer set search_path=''
set statement_timeout='60s'
as $f$
declare v_changed bigint; v_records bigint; v_remaining bigint; v_remaining_records bigint;
 v_now timestamptz:=clock_timestamp(); v_uid uuid:=auth.uid(); v_reason text:=btrim(coalesce(p_reason,''));
begin
 if v_uid is null or not coalesce(aureka_system.is_superadmin(),false) or not coalesce(aureka_system.password_rotation_complete(),false)
 or p_year is null or p_year not between 2000 and 2100 or (p_room is not null and not aureka_system.has_quality_room_access(p_room))
 then raise exception 'Akses rekonsiliasi otomatis ditolak.' using errcode='42501';end if;
 if p_limit is null or p_limit not between 1 and 150 or length(v_reason) not between 10 and 500 then raise exception 'Batas batch atau alasan tidak valid.' using errcode='22023';end if;
 v_reason:='Kecocokan unik sumber dan master tanpa konflik; '||v_reason;
 perform pg_advisory_xact_lock(175029,p_year);
 with candidates as materialized (
 select c.* from aureka_quality.superadmin_exact_response_candidates c
 where c.profile_year=p_year and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)
 ), locked_records as materialized (
 select r.id from aureka_quality.quality_records r
 where exists(select 1 from candidates c where c.record_id=r.id and c.record_updated_at=r.updated_at)
 and r.archived_at is null and r.status in ('ready','draft','reopened')
 order by r.id limit p_limit for update of r skip locked
 ), locked_responses as materialized (
 select c.*, rr.id locked_id from candidates c
 join locked_records l on l.id=c.record_id
 join aureka_quality.quality_record_responses rr on rr.id=c.response_id
 join aureka_quality.indicator_profiles ip on ip.id=c.indicator_id
 where rr.review_status='pending' and rr.updated_at=c.response_updated_at and ip.updated_at=c.profile_updated_at and ip.is_active and ip.status='published'
 order by c.response_id for update of rr skip locked for share of ip nowait
 ), prepared as materialized (
 select c.*,
 (c.embedded||c.raw)||jsonb_build_object('answer',c.target_label,'code',c.target_code,'source_value',c.source_label,
 'original_source_code',c.source_code,'review_required',false,'master_review_required',false,'mapping_status','mapped',
 'resolution_action','auto_exact','classification_note',v_reason,'classified_by',v_uid,'classified_at',v_now) normalized
 from locked_responses c
 ), updated as (
 update aureka_quality.quality_record_responses rr
 set response_label=p.target_label,response_code=p.target_code,classified_code=p.target_code,raw_value=p.normalized,
 classification_note=v_reason,classified_by=v_uid,classified_at=v_now,review_status='classified',updated_at=v_now
 from prepared p where rr.id=p.response_id and rr.review_status='pending'
 returning rr.id
 ), changes as materialized (
 select p.* from prepared p join updated u on u.id=p.response_id
 ), patches as (
 select record_id,jsonb_object_agg(profile_code,normalized) patch from changes group by record_id
 ), record_updates as (
 update aureka_quality.quality_records r
 set core_data=jsonb_set(r.core_data,'{indicator_values}',coalesce(r.core_data->'indicator_values','{}'::jsonb)||p.patch,true),updated_at=v_now
 from patches p where r.id=p.record_id returning r.id
 ), audit as (
 insert into aureka_quality.quality_reconciliation_audit(room_id,profile_year,indicator_id,record_id,response_id,action_type,source_label,source_code,target_label,target_code,decision_note,before_json,after_json,actor_id,created_at)
 select c.room_id,c.profile_year,c.indicator_id,c.record_id,c.response_id,'response_auto_mapped',c.source_label,c.source_code,c.target_label,c.target_code,v_reason,
 jsonb_build_object('source_label',c.source_label,'source_code',c.source_code,'response_label',c.response_label,'response_code',c.response_code,'review_status','pending'),
 jsonb_build_object('answer',c.target_label,'code',c.target_code,'source_label_preserved',c.source_label,'source_code_original',c.source_code,'review_status','classified','mapping_status','mapped'),
 v_uid,v_now from changes c returning id
 )
 select (select count(*) from audit),(select count(*) from record_updates) into v_changed,v_records;
 select count(*),count(distinct record_id) into v_remaining,v_remaining_records from aureka_quality.superadmin_exact_response_candidates c
 where c.profile_year=p_year and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id);
 return jsonb_build_object('year',p_year,'room_id',p_room,'responses_changed',v_changed,'records_changed',v_records,'remaining_responses',v_remaining,'remaining_records',v_remaining_records);
end;
$f$;
revoke all on function public.aureka_superadmin_exact_reconciliation_preview(integer,bigint),public.aureka_superadmin_exact_reconciliation_batch(integer,bigint,integer,text) from public,anon;
grant execute on function public.aureka_superadmin_exact_reconciliation_preview(integer,bigint),public.aureka_superadmin_exact_reconciliation_batch(integer,bigint,integer,text) to authenticated;
