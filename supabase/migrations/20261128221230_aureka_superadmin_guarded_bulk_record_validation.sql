-- Explicit Superadmin action; the session actor is never impersonated.
-- A clear source flag is necessary but not sufficient for bulk record validation.
create or replace view aureka_quality.bulk_validation_readiness with (security_invoker=true) as
with response_state as (
 select r.id,count(rr.id) n,
 count(rr.id) filter(where rr.review_status is null or rr.review_status not in ('classified','not_required')) pending,
 count(rr.id) filter(where ip.id is null or ip.room_id<>r.room_id or ip.profile_year<>r.profile_year or ip.measurement_grain<>r.measurement_grain or ip.status<>'published' or not ip.is_active) mismatch
 from aureka_quality.quality_records r
 left join aureka_quality.quality_record_responses rr on rr.record_id=r.id
 left join aureka_quality.indicator_profiles ip on ip.id=rr.indicator_id
 where r.archived_at is null and r.status='ready' and not r.review_required group by r.id
), provider_source as (
 select r.id,r.record_date,
 r.core_data->'form_fields'->>'Waktu Tunggu Rawat Jalan (Menit)' f,
 r.core_data->'calculated_fields'->>'Waktu Tunggu Rawat Jalan (Menit)' c,
 r.core_data->'form_fields'->>'Tanggal pengamatan' d,
 r.core_data->'form_fields'->>'Dokter' doctor,
 r.core_data->'form_fields'->>'Klinik' clinic,
 r.profile_year
 from aureka_quality.quality_records r
 where r.archived_at is null and r.status='ready' and not r.review_required and r.room_id=11 and r.measurement_grain='provider_day'
), provider_verified as (
 select s.id from provider_source s where
 case when f ~ '^[0-9]{1,8}([.][0-9]{1,8})?$' and c ~ '^[0-9]{1,8}([.][0-9]{1,8})?$' then f::numeric=c::numeric and f::numeric>=0 else false end
 and aureka_quality.history_iso_day(d)=record_date and nullif(btrim(doctor),'') is not null and nullif(btrim(clinic),'') is not null
 and (select count(*) from aureka_quality.indicator_profiles ip where ip.room_id=11 and ip.profile_year=s.profile_year and ip.status='published' and ip.is_active and ip.measurement_grain='provider_day')=1
 and exists(select 1 from aureka_quality.indicator_profiles ip where ip.room_id=11 and ip.profile_year=s.profile_year and ip.code='11.1' and ip.status='published' and ip.is_active and ip.measurement_grain='provider_day')
)
select r.id,r.room_id,r.profile_year,r.status,
 case when r.status='validated' then 'validated'
 when r.status<>'ready' then 'not_ready'
 when r.review_required is distinct from false then 'record_review_required'
 when r.record_date is null then 'missing_record_date'
 when not exists(select 1 from public.master_rooms m where m.id=r.room_id and m.is_active) then 'inactive_room'
 when coalesce(s.pending,0)>0 then 'response_pending'
 when coalesce(s.mismatch,0)>0 then 'profile_mismatch'
 when jsonb_typeof(r.core_data->'source_import'->'source_warnings')='array' and jsonb_array_length(r.core_data->'source_import'->'source_warnings')>0 then 'source_warning'
 when coalesce(s.n,0)=0 and pv.id is null then 'missing_response_evidence'
 else 'eligible' end readiness
from aureka_quality.quality_records r left join response_state s on s.id=r.id left join provider_verified pv on pv.id=r.id
where r.archived_at is null and r.status<>'archived';
revoke all on aureka_quality.bulk_validation_readiness from public,anon,authenticated;
create or replace function public.aureka_superadmin_validation_preview(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.is_superadmin(),false) or not coalesce(aureka_system.password_rotation_complete(),false)
 or p_year is null or p_year not between 2000 and 2100
 or (p_room is not null and not aureka_system.has_quality_room_access(p_room))
 then raise exception 'Superadmin aktif dan cakupan valid diperlukan.' using errcode='42501';end if;
 with s as materialized(select readiness from aureka_quality.bulk_validation_readiness where profile_year=p_year and (p_room is null or room_id=p_room) and aureka_system.has_quality_room_access(room_id)),
 g as (select readiness,count(*) n from s group by 1)
 select jsonb_build_object('year',p_year,'room_id',p_room,'total',(select count(*) from s),'eligible',(select count(*) from s where readiness='eligible'),
 'validated',(select count(*) from s where readiness='validated'),'states',coalesce((select jsonb_agg(jsonb_build_object('state',readiness,'count',n) order by readiness) from g),'[]')) into result;
 return result;
end;
$f$;
create or replace function public.aureka_superadmin_validate_ready_batch(p_year integer,p_room bigint,p_limit integer default 100,p_reason text default null)
returns jsonb language plpgsql security definer set search_path=''
set statement_timeout='60s'
as $f$
declare v_id uuid; v_changed integer:=0; v_reason text:=btrim(coalesce(p_reason,'')); v_remaining bigint;
begin
 if auth.uid() is null or not coalesce(aureka_system.is_superadmin(),false) or not coalesce(aureka_system.password_rotation_complete(),false)
 or p_year is null or p_year not between 2000 and 2100
 or (p_room is not null and not aureka_system.has_quality_room_access(p_room))
 then raise exception 'Superadmin aktif dan cakupan valid diperlukan.' using errcode='42501';end if;
 if p_limit is null or p_limit not between 1 and 100 or length(v_reason) not between 10 and 500 then raise exception 'Batas batch atau alasan tidak valid.' using errcode='22023';end if;
 -- Prevent concurrent bulk sessions; existing record reviewer owns official audit trail.
 perform pg_advisory_xact_lock(175029, p_year);
 for v_id in
   select r.id from aureka_quality.quality_records r
   join aureka_quality.bulk_validation_readiness s on s.id=r.id
   where s.readiness='eligible' and r.profile_year=p_year and (p_room is null or r.room_id=p_room)
   and aureka_system.has_quality_room_access(r.room_id)
   order by r.id limit p_limit for update of r skip locked
 loop
   if exists(select 1 from aureka_quality.bulk_validation_readiness s where s.id=v_id and s.readiness='eligible') then
     if public.aureka_validator_review_quality_record(v_id,'validated','Validasi massal Superadmin — pemeriksaan kelayakan sumber; '||v_reason) then
       v_changed:=v_changed+1;
     end if;
   end if;
 end loop;
 select count(*) into v_remaining from aureka_quality.bulk_validation_readiness s where s.profile_year=p_year and (p_room is null or s.room_id=p_room) and s.readiness='eligible' and aureka_system.has_quality_room_access(s.room_id);
 return jsonb_build_object('year',p_year,'room_id',p_room,'validated_now',v_changed,'remaining_eligible',v_remaining);
end;
$f$;
revoke all on function public.aureka_superadmin_validation_preview(integer,bigint),public.aureka_superadmin_validate_ready_batch(integer,bigint,integer,text) from public,anon;
grant execute on function public.aureka_superadmin_validation_preview(integer,bigint),public.aureka_superadmin_validate_ready_batch(integer,bigint,integer,text) to authenticated;
