-- Clinical journey: source observation coverage, not a derived care sequence.
-- Stage mapping is explicitly tied to actual published profile keys.
create or replace function public.aureka_clinical_journey_summary(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$
declare result jsonb; v_igd boolean;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or p_year is null or p_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Cakupan analisis alur pelayanan tidak tersedia.' using errcode='42501';end if;
 v_igd:= (p_room is null or p_room=6) and coalesce(aureka_system.has_quality_room_access(6),false)
   and coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false);
 with stage_defs(stage,ord,label) as (values
 ('igd',1,'IGD dan keputusan pelayanan'),('ekg',2,'Pemeriksaan EKG dan stratifikasi Killip'),('lab',3,'Laboratorium'),('radiology',4,'Radiologi'),
 ('intervention',5,'Revaskularisasi / intervensi'),('pharmacy',6,'Farmasi'),('transfer',7,'Transfer dan kesinambungan perawatan'),('visite',8,'Visite dokter spesialis'),('outcome',9,'Luaran klinis dan LOS')),
 profiles as materialized (
 select p.id,p.room_id,p.code,p.title,p.measurement_grain,
 case
 when p.room_id=6 and p.code in ('6.1','6.2','6.3','6.4','6.5','6.6','6.7') then 'igd'
 when p.room_id=26 and p.code in ('26.1','26.2') then 'ekg'
 when p.room_id=9 and p.code in ('9.1','9.2','9.3','9.4','9.5') then 'lab'
 when p.room_id=10 and p.code in ('10.1','10.2','10.3','10.4') then 'radiology'
 when p.room_id=26 and p.code in ('26.3','26.15') then 'intervention'
 when p.room_id=5 and p.code in ('5.1','5.2','5.3','5.4','5.5') then 'pharmacy'
 when p.title ~* '^(Kelengkapan Assessment Pengantar Transfer Pasien dari IGD|Unplanned ICU Transfer|Kestabilan Kondisi Bayi Saat Ditransfer)' then 'transfer'
 when lower(btrim(p.title))='kepatuhan jam visite dokter spesialis' then 'visite'
 when p.room_id=26 and p.code in ('26.8','26.9','26.13','26.14') then 'outcome'
 end stage
 from aureka_quality.indicator_profiles p where p.profile_year=p_year and p.status='published' and p.is_active
 and (p_room is null or p.room_id=p_room) and aureka_system.has_quality_room_access(p.room_id)
 ), records as materialized (
 select r.id,r.room_id,r.measurement_grain,r.status,r.patient_index_id,r.record_date,r.core_data
 from aureka_quality.quality_records r where r.profile_year=p_year and r.archived_at is null and r.status<>'archived'
 and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
 ), evidence as materialized (
 select e.id,e.episode_id from aureka_quality.historical_verified_evidence e join records r on r.id=e.id where e.episode_id is not null
 ), obs as materialized (
 select p.stage,p.id profile_id,r.id record_id,r.status,r.measurement_grain,e.episode_id,
   (rr.review_status in ('classified','not_required')) response_cleared
 from profiles p join aureka_quality.quality_record_responses rr on rr.indicator_id=p.id
 join records r on r.id=rr.record_id and r.room_id=p.room_id and r.measurement_grain=p.measurement_grain
 left join evidence e on e.id=r.id
 where p.stage is not null
 and (nullif(btrim(rr.response_label),'') is not null or rr.response_code is not null or nullif(btrim(rr.raw_value->>'answer'),'') is not null)
 ), coverage as (
 select s.stage,s.ord,s.label,(select count(*) from profiles p where p.stage=s.stage) profiles,
 (select count(*) from obs o where o.stage=s.stage) observations,
 (select count(distinct record_id) from obs o where o.stage=s.stage) source_records,
 (select count(*) from obs o where o.stage=s.stage and o.status='validated' and o.response_cleared) approved_observations,
 (select count(distinct episode_id) from obs o where o.stage=s.stage and o.measurement_grain='patient_episode') linked_local_episodes,
 (select count(*) from obs o where o.stage=s.stage and o.measurement_grain<>'patient_episode') non_episode_observations
 from stage_defs s
 ), consultation as (
 select count(*) n,
 count(*) filter(where a.match_status='matched_unique_linked' and r.id is not null) linked,
 count(*) filter(where a.match_status='matched_unique_linked' and r.id is not null and a.registration_at is not null and a.consultation_at>=a.registration_at
 and a.calculated_elapsed_minutes is not null and abs(a.calculated_elapsed_minutes-extract(epoch from(a.consultation_at-a.registration_at))/60.0)<1) timed
 from aureka_quality.igd_consultation_audits a left join records r on r.id=a.linked_quality_record_id and r.room_id=6
 where v_igd and a.profile_year=p_year
 ), pathway as (
 select count(*) n,count(*) filter(where a.status='validated') validated,
 count(*) filter(where r.id is not null) source_linked,
 count(*) filter(where e.episode_id is not null) episode_linked
 from aureka_quality.clinical_pathway_audits a left join records r on r.id=a.source_quality_record_id and r.patient_index_id=a.patient_index_id
 left join evidence e on e.id=r.id
 where a.status<>'archived' and a.admission_date>=make_date(p_year,1,1) and a.admission_date<make_date(p_year+1,1,1)
 and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
 ), reviews as (
 select count(*) n,count(*) filter(where a.status='validated') validated,count(*) filter(where r.id is not null) source_linked
 from aureka_quality.clinical_death_audits a left join records r on r.id=a.source_record_id and r.patient_index_id=a.patient_index_id
 where a.status<>'archived' and (a.created_at at time zone 'Asia/Pontianak')::date>=make_date(p_year,1,1)
 and (a.created_at at time zone 'Asia/Pontianak')::date<make_date(p_year+1,1,1)
 and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
 ), stemi as (
 select count(distinct d.id) n,count(distinct d.id) filter(where d.coding_status='validated') validated,
 count(distinct e.episode_id) local_episodes
 from aureka_quality.historical_diagnosis_items d join records r on r.id=d.id left join evidence e on e.id=d.id
 where d.icd10_code in ('I21.0','I21.1','I21.2','I21.3') and not d.review_required
 )
 select jsonb_build_object('year',p_year,'room_id',p_room,'basis','source_coverage_not_patient_sequence_v1',
 'stages',(select jsonb_agg(to_jsonb(c) order by ord) from coverage c),
 'consultation',case when v_igd then (select to_jsonb(c) from consultation c) end,
 'pathway',(select to_jsonb(c) from pathway c),'clinical_review',(select to_jsonb(c) from reviews c),
 'stemi_candidates',(select to_jsonb(c) from stemi c),
 'local_closed_episodes',(select count(*) from evidence),
 'record_count',(select count(*) from records))
 into result;
 return result;
end;
$f$;
revoke all on function public.aureka_clinical_journey_summary(integer,bigint) from public,anon;
grant execute on function public.aureka_clinical_journey_summary(integer,bigint) to authenticated;
-- Closed loop: evaluations are evidence for follow-up, not automatic re-scoring.
create or replace function public.aureka_risk_control_effectiveness(p_risk_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $f$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or coalesce(aureka_system.current_role_code(),'') not in ('ADMIN','PMKP')
 or not coalesce(public.aureka_has_permission('risk.read'),false)
 then raise exception 'Akses evaluasi lintas modul ditolak.' using errcode='42501';end if;
 if not exists(select 1 from aureka_risk.risk_register r where r.id=p_risk_id and aureka_system.can_access_room_or_global(r.unit_id))
 then raise exception 'Risiko tidak tersedia dalam cakupan.' using errcode='42501';end if;
 with risk as materialized(select r.id,r.risk_score,r.residual_score,r.status from aureka_risk.risk_register r where r.id=p_risk_id),
 plans as materialized (
 select m.id,m.plan_code,m.status,pr.target_likelihood,pr.target_impact
 from aureka_risk.mitigation_plan_risks pr join aureka_risk.mitigation_plans m on m.id=pr.plan_id
 where pr.risk_id=p_risk_id and aureka_system.can_access_room_or_global(m.owner_room_id)
 ), fmeas as materialized (
 select f.id from aureka_risk.fmea_analyses f where f.risk_register_id=p_risk_id
 and (f.analysis_type is distinct from 'reactive' or (coalesce(public.aureka_has_permission('incident.read.investigation_detail'),false) and aureka_patient_safety.can_manage_workflow()))
 ), links as (
 select l.action_id,l.source_kind,l.source_id
 from aureka_governance.action_source_links l
 where l.unlinked_at is null and ((l.source_kind='risk' and l.source_id=p_risk_id) or
 (l.source_kind='mitigation' and exists(select 1 from plans p where p.id=l.source_id)) or
 (l.source_kind='fmea' and exists(select 1 from fmeas f where f.id=l.source_id)))
 ), actions as materialized (
 select distinct a.id,a.title,a.status,a.due_date,a.improvement_method
 from links l join aureka_governance.actions a on a.id=l.action_id
 where aureka_system.can_access_room_or_global(a.assigned_room_id)
 ), eval as (
 select a.id,a.title,a.status,a.due_date,a.improvement_method,
 e.result,e.decision,e.evaluated_at,
 coalesce((select jsonb_agg(jsonb_build_object('kind',l.source_kind,'id',l.source_id) order by l.source_kind,l.source_id) from links l where l.action_id=a.id),'[]') sources
 from actions a left join lateral (select x.result,x.decision,x.evaluated_at from aureka_governance.action_evaluations x where x.action_id=a.id order by x.evaluated_at desc,x.id desc limit 1) e on true
 )
 select jsonb_build_object('risk_id',p_risk_id,'basis','linked_evaluation_evidence_v1',
 'baseline',(select risk_score from risk),'residual',(select residual_score from risk),
 'plans',(select coalesce(jsonb_agg(to_jsonb(p) order by p.plan_code),'[]') from plans p),
 'fmea_count',(select count(*) from fmeas),
 'action_count',(select count(*) from actions),
 'evaluated_count',(select count(*) from eval where evaluated_at is not null),
 'effective_count',(select count(*) from eval where result='efektif'),
 'actions',(select coalesce(jsonb_agg(to_jsonb(x) order by x.due_date nulls last,x.id),'[]') from (select * from eval order by due_date nulls last,id limit 100) x))
 into v_result;
 return v_result;
end;
$f$;
revoke all on function public.aureka_risk_control_effectiveness(uuid) from public,anon;
grant execute on function public.aureka_risk_control_effectiveness(uuid) to authenticated;
