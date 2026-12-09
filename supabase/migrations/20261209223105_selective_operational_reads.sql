-- Same authorization and count formulas as the existing operational signals RPC.
-- Dashboard callers do not need episode integrity or staff-attribution scans.
CREATE OR REPLACE FUNCTION public.aureka_operational_signals_scoped(p_year integer, p_room bigint, p_include_episode boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_role text := aureka_system.current_role_code();
  v_quality_rooms bigint[] := aureka_system.quality_read_room_ids();
  v_today date := (now() at time zone 'Asia/Pontianak')::date;
  v_quality boolean := coalesce(public.aureka_has_permission('quality.read.aggregate'),false);
  v_safety boolean := coalesce(public.aureka_has_permission('incident.read'),false);
  v_risk boolean := coalesce(public.aureka_has_permission('risk.read'),false);
  v_hr boolean := coalesce(public.aureka_has_permission('hr.read.performance'),false);
  v_quality_data jsonb; v_episode jsonb; v_safety_data jsonb; v_risk_data jsonb; v_program jsonb;
begin
  if auth.uid() is null or v_role is null or not coalesce(aureka_system.password_rotation_complete(),false)
    or p_year is null or p_year not between 2000 and 2100
    or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
  then raise exception 'Cakupan pemantauan tidak tersedia untuk akun ini.' using errcode='42501'; end if;
  if v_quality then
    select jsonb_build_object('records',count(*),'ready',count(*) filter(where r.status='ready'),
      'submitted_audits',(select count(*) from aureka_quality.clinical_pathway_audits c where c.status='submitted' and c.admission_date>=make_date(p_year,1,1) and c.admission_date<make_date(p_year+1,1,1) and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)),
      'submitted_reviews',(select count(*) from aureka_quality.clinical_death_audits c where c.status='submitted' and (c.created_at at time zone 'Asia/Pontianak')::date>=make_date(p_year,1,1) and (c.created_at at time zone 'Asia/Pontianak')::date<make_date(p_year+1,1,1) and (p_room is null or c.room_id=p_room) and aureka_system.has_quality_room_access(c.room_id)))
    into v_quality_data from aureka_quality.quality_records r where r.profile_year=p_year and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and r.room_id = ANY(v_quality_rooms);
    if p_include_episode is true then
    with src as materialized (
      select r.id,r.patient_index_id,
      coalesce(nullif(btrim(r.core_data->>'admission_at'),''),nullif(btrim(r.subject_json->>'admission_at'),'')) a,
      coalesce(nullif(btrim(r.core_data->>'discharge_at'),''),nullif(btrim(r.subject_json->>'discharge_at'),'')) d
      from aureka_quality.quality_records r
      where r.profile_year=p_year and r.archived_at is null and r.status='validated' and r.measurement_grain='patient_episode' and (p_room is null or r.room_id=p_room) and r.room_id = ANY(v_quality_rooms)
    ), parsed as (
      select id,patient_index_id,
      case when a ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_input_is_valid(left(a,10),'date') then left(a,10)::date end admission_day,
      case when d ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|[T ])' and pg_input_is_valid(left(d,10),'date') then left(d,10)::date end discharge_day
      from src
    ), grouped as (
      select patient_index_id,admission_day,discharge_day,count(*) n from parsed
      where patient_index_id is not null and admission_day is not null and discharge_day>=admission_day group by 1,2,3
    ), attribution as (
      select a.record_id,count(distinct a.staff_id) n
      from aureka_quality.quality_record_staff_attributions a join src s on s.id=a.record_id
      where v_hr and lower(btrim(a.field_key)) in ('dpjp','dokter penanggung jawab pasien') group by a.record_id
    )
    select jsonb_build_object('records',(select count(*) from src),
      'linked_patient',(select count(*) from src where patient_index_id is not null),
      'complete_dates',(select count(*) from parsed where admission_day is not null and discharge_day>=admission_day),
      'invalid_sequence',(select count(*) from parsed where discharge_day<admission_day),
      'unique_candidate_records',coalesce((select sum(n) from grouped where n=1),0),
      'duplicate_candidate_records',coalesce((select sum(n) from grouped where n>1),0),
      'dpjp_unique',case when v_hr then (select count(*) from attribution where n=1) else null end,
      'dpjp_ambiguous',case when v_hr then (select count(*) from attribution where n>1) else null end)
    into v_episode;
    end if;
  end if;
  if v_safety then
    select jsonb_build_object('records',count(*),'review_over_48h',count(*) filter(where status in ('submitted','under_review') and submitted_at<now()-interval '48 hours'))
    into v_safety_data from aureka_patient_safety.incidents i
    where i.incident_date>=make_date(p_year,1,1) and i.incident_date<make_date(p_year+1,1,1)
      and (p_room is null or i.room_id=p_room)
      and (aureka_system.has_quality_room_access(i.room_id) or (i.room_id is null and p_room is null and v_role in ('ADMIN','PMKP')));
  end if;
  if v_risk then
    select jsonb_build_object('open_due',count(*) filter(where lower(r.status)='open' and r.due_date<v_today),
      'open_very_high',count(*) filter(where lower(r.status)='open' and lower(r.risk_level) in ('sangat tinggi','very high')),
      'mitigation_due',(select count(*) from aureka_risk.mitigation_plans m where m.status in ('approved','in_progress','pending_kabid','pending_director','pending_board') and m.target_date<v_today and (p_room is null or m.owner_room_id=p_room) and (aureka_system.has_quality_room_access(m.owner_room_id) or (m.owner_room_id is null and p_room is null and v_role in ('ADMIN','PMKP')))))
    into v_risk_data from aureka_risk.risk_register r
    where (p_room is null or r.unit_id=p_room)
      and (aureka_system.has_quality_room_access(r.unit_id) or (r.unit_id is null and p_room is null and v_role in ('ADMIN','PMKP')));
  end if;
  -- Existing governed action list applies actor/role authorization. Narrow it
  -- further by requested unit; no titles or descriptions leave this RPC.
  if v_role in ('ADMIN','PMKP','MANAGEMENT','DIREKTUR','DEWAN_PENGAWAS','KABID','PIC','VALIDATOR') then
    select jsonb_build_object('overdue',count(*) filter(where a->>'status' in ('terbuka','berjalan','selesai') and
        case when pg_input_is_valid(a->>'due_date','date') then (a->>'due_date')::date<v_today else false end),
      'awaiting_evaluation',count(*) filter(where a->>'status'='selesai'))
    into v_program from jsonb_array_elements(public.aureka_gov_program_list(null)->'actions') a
    where p_room is null or a->>'assigned_room_id'=p_room::text;
  end if;
  return jsonb_build_object('year',p_year,'room_id',p_room,'as_of',v_today,'scope','authorized_records_only',
    'quality',v_quality_data,'episode_integrity',v_episode,'safety',v_safety_data,'risk',v_risk_data,'program',v_program);
end;
$function$;

revoke all on function public.aureka_operational_signals_scoped(integer,bigint,boolean) from public,anon;
grant execute on function public.aureka_operational_signals_scoped(integer,bigint,boolean) to authenticated;
do $$begin
 if has_function_privilege('anon','public.aureka_operational_signals_scoped(integer,bigint,boolean)','EXECUTE')
 or not has_function_privilege('authenticated','public.aureka_operational_signals_scoped(integer,bigint,boolean)','EXECUTE')
 or exists(select 1 from pg_proc where oid='public.aureka_operational_signals_scoped(integer,bigint,boolean)'::regprocedure and prosecdef)
 then raise exception 'Scoped operational reads must remain authenticated and security invoker';end if;
end;$$;
