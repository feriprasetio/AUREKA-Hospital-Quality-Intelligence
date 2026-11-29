
-- Service-only projection. Existing SPM hospital aggregate role policy is preserved.
create or replace function aureka_quality.spm_shared_profiles(p_year integer)
returns setof aureka_quality.indicator_profiles language sql stable security invoker set search_path='' as $$
 select i.* from aureka_quality.indicator_profiles i
 join (values (14::bigint,'14.4'),(18,'18.4'),(19,'19.8'),(20,'20.8'),(22,'22.7'),(23,'23.5'),(24,'24.8'),(25,'25.12'),(26,'26.7'),(27,'27.9'),(37,'37.6')) s(room_id,code)
 on s.room_id=i.room_id and s.code=i.code where i.profile_year=p_year and i.status='published' and i.is_active and i.measurement_grain='patient_episode'
$$;
revoke all on function aureka_quality.spm_shared_profiles(integer) from public,anon,authenticated,service_role;
create or replace function aureka_quality.spm_shared_policy(p_year integer,p_actor uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select p_year between 1900 and 2200 and exists(
 select 1 from aureka_system.user_profiles u join aureka_system.app_roles r on r.id=u.role_id
 where u.user_id=p_actor and u.is_active and u.deactivated_at is null and not coalesce(u.must_change_password,false) and r.is_active
 and r.code in ('ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR'))
 and (select count(*) from aureka_quality.spm_indicators i where i.profile_year=p_year and i.is_active and i.owner_room_id is null and
 ((i.code='SPM-019' and i.source_mode='quality_linked' and i.source_config @> '{"source_room_ids":[14,18,19,20,22,23,24,25,26,27,37],"source_statuses":["ready","validated"],"source_indicator_codes":["14.4","18.4","19.8","20.8","22.7","23.5","24.8","25.12","26.7","27.9","37.6"],"window_start_time":"06:00","window_end_time":"14:00"}'::jsonb
 and jsonb_array_length(i.source_config->'source_room_ids')=11 and jsonb_array_length(i.source_config->'source_indicator_codes')=11 and jsonb_array_length(i.source_config->'source_statuses')=2)
 or (i.code='SPM-022' and i.source_mode='quality_denominator_linked' and i.source_config @> '{"source_room_ids":[14,18,19,20,22,23,24,25,26,27,37],"source_statuses":["ready","validated"],"source_measurement_grain":"patient_episode","period_date_field":"record_date"}'::jsonb
 and jsonb_array_length(i.source_config->'source_room_ids')=11 and jsonb_array_length(i.source_config->'source_statuses')=2)))=2
$$;
revoke all on function aureka_quality.spm_shared_policy(integer,uuid) from public,anon,authenticated,service_role;
create or replace function public.aureka_spm_shared_source_access(p_year integer)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and coalesce(aureka_quality.spm_shared_policy(p_year,auth.uid()),false)
$$;
revoke all on function public.aureka_spm_shared_source_access(integer) from public,anon;
grant execute on function public.aureka_spm_shared_source_access(integer) to authenticated;
create or replace function aureka_quality.spm_shared_records(p_year integer)
returns setof aureka_quality.quality_records language sql stable security invoker set search_path='' as $$
 select r.* from aureka_quality.quality_records r where r.profile_year=p_year and r.status in ('ready','validated') and r.archived_at is null
 and r.measurement_grain='patient_episode' and r.room_id in (14,18,19,20,22,23,24,25,26,27,37)
$$;
revoke all on function aureka_quality.spm_shared_records(integer) from public,anon,authenticated,service_role;
create or replace function aureka_quality.spm_shared_manifest(p_year integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with p as materialized(select * from aureka_quality.spm_shared_profiles(p_year)),
 r as materialized(select id,room_id,record_date,status,created_at,updated_at,core_data from aureka_quality.spm_shared_records(p_year)),
 s as materialized(select x.record_id,x.indicator_id,x.review_status,x.response_code,x.response_label,x.raw_value from aureka_quality.quality_record_responses x join r on r.id=x.record_id join p on p.id=x.indicator_id),
 f as(select extract(month from record_date)::integer as month_num,count(*) as n,count(*) filter(where status='validated') as verified from r where record_date>=make_date(p_year,1,1) and record_date<make_date(p_year+1,1,1) group by 1)
 select jsonb_build_object('year',p_year,'profiles',(select coalesce(jsonb_agg(to_jsonb(p) order by p.room_id,p.code),'[]') from p),'records',(select count(*) from r),
 'fingerprint',encode(sha256(convert_to((select coalesce(string_agg(md5(to_jsonb(p)::text),'' order by p.id),'') from p)||':'||(select coalesce(string_agg(md5(to_jsonb(r)::text),'' order by r.id),'') from r)||':'||(select coalesce(string_agg(md5(to_jsonb(s)::text),'' order by s.record_id,s.indicator_id,md5(to_jsonb(s)::text)),'') from s),'UTF8')),'hex'),
 'falls',(select jsonb_agg(jsonb_build_object('month',m.month_num,'denominator',coalesce(f.n,0),'validated_records',coalesce(f.verified,0)) order by m.month_num) from generate_series(1,12) m(month_num) left join f on f.month_num=m.month_num))
$$;
revoke all on function aureka_quality.spm_shared_manifest(integer) from public,anon,authenticated,service_role;
create or replace function public.aureka_spm_shared_source_manifest(p_year integer,p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(aureka_quality.spm_shared_policy(p_year,p_actor),false) then raise exception 'Akses sumber SPM ditolak.' using errcode='42501';end if;
 return aureka_quality.spm_shared_manifest(p_year);
end;
$$;
revoke all on function public.aureka_spm_shared_source_manifest(integer,uuid) from public,anon,authenticated;
grant execute on function public.aureka_spm_shared_source_manifest(integer,uuid) to service_role;
create or replace function aureka_quality.spm_project_response(v jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(v)='object' then (select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(v) where key in ('answer','code','code_only','mapping_status','source_code','review_required','review_status','source_value','source_label','numerator','denominator','time','start','end','minutes','value','occurrence')) else null end
$$;
revoke all on function aureka_quality.spm_project_response(jsonb) from public,anon,authenticated,service_role;
create or replace function public.aureka_spm_shared_source_page(p_year integer,p_actor uuid,p_offset integer,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if not coalesce(aureka_quality.spm_shared_policy(p_year,p_actor),false) then raise exception 'Akses sumber SPM ditolak.' using errcode='42501';end if;
 if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 400 then raise exception 'Halaman sumber SPM tidak valid.' using errcode='22023';end if;
 with profiles as materialized(select id,code,room_id from aureka_quality.spm_shared_profiles(p_year)),
 src as materialized(select r.id,r.room_id,r.record_date,r.status,r.created_at,r.updated_at,r.core_data from aureka_quality.spm_shared_records(p_year) r order by r.id limit p_limit offset p_offset),
 projected as(
 select s.id,s.room_id,s.record_date,s.status,s.created_at,s.updated_at,
 jsonb_build_object('record_date',s.core_data->'record_date','admission_at',s.core_data->'admission_at',
 'source_import',jsonb_build_object('exclude_from_profile_year_metrics',s.core_data->'source_import'->'exclude_from_profile_year_metrics'),
 'form_fields',(select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(case when jsonb_typeof(coalesce(s.core_data->'form_fields',s.core_data->'form_data'))='object' then coalesce(s.core_data->'form_fields',s.core_data->'form_data') else '{}'::jsonb end) where key in ('Tanggal pengamatan','Tanggal Masuk','Tanggal Audit','Tanggal Aduan','Tanggal Dilayani','Tanggal Permintaan')),
 'indicator_values',(select coalesce(jsonb_object_agg(v.key,aureka_quality.spm_project_response(v.value)),'{}') from jsonb_each(case when jsonb_typeof(s.core_data->'indicator_values')='object' then s.core_data->'indicator_values' else '{}'::jsonb end) v
 where exists(select 1 from profiles p where p.room_id=s.room_id and v.key in (p.code,p.id::text)))) as core_data
 from src s),
 reviews as(select x.record_id,x.indicator_id,x.review_status,x.response_code,x.response_label,aureka_quality.spm_project_response(x.raw_value) as raw_value from aureka_quality.quality_record_responses x join src s on s.id=x.record_id join profiles p on p.id=x.indicator_id and p.room_id=s.room_id)
 select jsonb_build_object('rows',(select coalesce(jsonb_agg(to_jsonb(projected) order by id),'[]') from projected),'reviews',(select coalesce(jsonb_agg(to_jsonb(reviews) order by record_id,indicator_id),'[]') from reviews)) into v_result;
 return v_result;
end;
$$;
revoke all on function public.aureka_spm_shared_source_page(integer,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.aureka_spm_shared_source_page(integer,uuid,integer,integer) to service_role;
comment on function public.aureka_spm_shared_source_page(integer,uuid,integer,integer) is 'Bounded internal projection for the SPM aggregate server; no patient identity fields. Service-only execution.';

