
create or replace function aureka_quality.realcost_canonical_candidate_state(
 p_identity_complete boolean,p_batch_keys bigint,p_patient_matches bigint,p_encounter_matches bigint
) returns text language sql immutable security invoker set search_path='' as $$
 select case when not coalesce(p_identity_complete,false) then 'identity_or_dates_missing'
 when p_batch_keys<>1 or p_patient_matches>1 or p_encounter_matches>1 then 'ambiguous'
 when p_patient_matches=0 then 'patient_not_indexed'
 when p_encounter_matches=0 then 'no_approved_encounter'
 when p_patient_matches=1 and p_encounter_matches=1 then 'unique_approved_encounter_candidate'
 else 'ambiguous' end
$$;
revoke all on function aureka_quality.realcost_canonical_candidate_state(boolean,bigint,bigint,bigint) from public,anon,authenticated,service_role;
create or replace function public.aureka_realcost_canonical_coverage(p_import_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(public.aureka_has_permission('realcost.read.aggregate'),false)
 or not coalesce(public.aureka_has_permission('realcost.read.detail'),false)
 or not coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
 or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 or not coalesce(public.aureka_has_permission('patient.read.quality_profile'),false)
 or exists(select 1 from public.master_rooms m where m.is_active and not aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses rekonsiliasi encounter dan biaya ditolak.' using errcode='42501';end if;
 if not exists(select 1 from aureka_quality.realcost_imports i where i.id=p_import_id and i.status='completed')
 then raise exception 'Sumber impor selesai tidak tersedia.' using errcode='42501';end if;
 with batch0 as materialized(
 select e.id,e.admission_date,e.discharge_date,
 case when trim(i.medical_record_number) ~ '^[0-9][0-9 .-]{0,20}$' then aureka_quality.normalize_no_rm(i.medical_record_number) end mrn
 from aureka_quality.realcost_episodes e left join aureka_quality.realcost_patient_identity i on i.episode_id=e.id
 where e.import_id=p_import_id
 ), batch as materialized(
 select b.*,count(*) over(partition by mrn,admission_date,discharge_date) batch_keys from batch0 b
 ), index_rows as materialized(
 select aureka_quality.normalize_no_rm(p.no_rm) mrn,p.patient_id
 from aureka_quality.patient_index p
 where p.patient_id is not null and trim(p.no_rm) ~ '^[0-9][0-9 .-]{0,20}$'
 ), indexed as materialized(
 select distinct i.mrn,i.patient_id from index_rows i where i.mrn is not null and exists(select 1 from batch b where b.mrn=i.mrn)
 ), indexed_counts as materialized(
 select mrn,count(*) patient_matches from indexed group by mrn
 ), approved as materialized(
 select distinct l.encounter_id,l.patient_id,l.admission_day,l.discharge_day
 from aureka_quality.approved_canonical_encounter_links l
 where aureka_system.has_quality_room_access(l.room_id)
 ), matched as materialized(
 select b.id,count(distinct a.encounter_id) encounter_matches
 from batch b join indexed i on i.mrn=b.mrn join approved a on a.patient_id=i.patient_id and a.admission_day=b.admission_date and a.discharge_day=b.discharge_date
 group by b.id
 ), classified as (
 select b.id,aureka_quality.realcost_canonical_candidate_state(
 b.mrn is not null and b.admission_date is not null and b.discharge_date is not null and b.discharge_date>=b.admission_date,
 b.batch_keys,coalesce(i.patient_matches,0),coalesce(m.encounter_matches,0)) state
 from batch b left join indexed_counts i on i.mrn=b.mrn left join matched m on m.id=b.id
 ), counts as (select state,count(*) n from classified group by state)
 select jsonb_build_object('import_id',p_import_id,'basis','approved_encounter_exact_candidate_v1','episodes',(select count(*) from batch),
 'states',coalesce((select jsonb_agg(jsonb_build_object('state',state,'count',n) order by state) from counts),'[]'::jsonb))
 into v_result;
 return v_result;
end;$$;
revoke all on function public.aureka_realcost_canonical_coverage(uuid) from public,anon;
grant execute on function public.aureka_realcost_canonical_coverage(uuid) to authenticated;
comment on function public.aureka_realcost_canonical_coverage(uuid) is 'Whole-hospital restricted aggregate exact-match coverage, completed import only, independent canonical approvals required. No raw identity, costs or automatic linkage.';
do $test$
begin
 if aureka_quality.realcost_canonical_candidate_state(false,1,1,1)<>'identity_or_dates_missing'
 or aureka_quality.realcost_canonical_candidate_state(true,2,1,1)<>'ambiguous'
 or aureka_quality.realcost_canonical_candidate_state(true,1,2,1)<>'ambiguous'
 or aureka_quality.realcost_canonical_candidate_state(true,1,1,2)<>'ambiguous'
 or aureka_quality.realcost_canonical_candidate_state(true,1,0,0)<>'patient_not_indexed'
 or aureka_quality.realcost_canonical_candidate_state(true,1,1,0)<>'no_approved_encounter'
 or aureka_quality.realcost_canonical_candidate_state(true,1,1,1)<>'unique_approved_encounter_candidate'
 then raise exception 'Synthetic classification failed';end if;
 begin perform public.aureka_realcost_canonical_coverage('00000000-0000-0000-0000-000000000000');raise exception 'Unauthenticated access accepted';exception when insufficient_privilege then null;end;
 if has_function_privilege('anon','public.aureka_realcost_canonical_coverage(uuid)','EXECUTE') or has_function_privilege('authenticated','aureka_quality.realcost_canonical_candidate_state(boolean,bigint,bigint,bigint)','EXECUTE') then raise exception 'Unexpected grant';end if;
end;$test$;

