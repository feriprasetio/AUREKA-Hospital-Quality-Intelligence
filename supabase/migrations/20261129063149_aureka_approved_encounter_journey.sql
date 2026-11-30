
create or replace function public.aureka_approved_encounter_journey(p_record_id uuid,p_room bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_anchor record; v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('patient.read.identifiable'),false)
 or not coalesce(public.aureka_has_permission('patient.read.quality_profile'),false)
 or not coalesce(public.aureka_has_permission('patient.read.clinical_detail'),false)
 then raise exception 'Akses perjalanan encounter ditolak.' using errcode='42501';end if;
 select l.* into v_anchor from aureka_quality.approved_canonical_encounter_links l
 where l.record_id=p_record_id and (p_room is null or l.room_id=p_room)
 and aureka_system.has_quality_room_access(l.room_id);
 if not found then raise exception 'Encounter disetujui tidak tersedia dalam cakupan.' using errcode='42501';end if;
 with links as materialized(
 select l.record_id,l.room_id from aureka_quality.approved_canonical_encounter_links l
 where l.encounter_id=v_anchor.encounter_id and l.patient_id=v_anchor.patient_id
 and (p_room is null or l.room_id=p_room) and aureka_system.has_quality_room_access(l.room_id)
 ), events as materialized(
 select 'logbook'::text kind,r.id,r.id source_id,r.room_id,r.record_date::text event_date,'Tanggal record'::text date_basis,r.status
 from links l join aureka_quality.quality_records r on r.id=l.record_id
 union all
 select 'pathway',a.id,l.record_id,a.room_id,a.admission_date::text,'Tanggal masuk pada audit',a.status
 from links l join aureka_quality.clinical_pathway_audits a on a.source_quality_record_id=l.record_id
 where a.patient_index_id=v_anchor.patient_id and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
 union all
 select 'clinical_review',a.id,l.record_id,a.room_id,(a.created_at at time zone 'Asia/Pontianak')::date::text,'Tanggal pembuatan telaah',a.status
 from links l join aureka_quality.clinical_death_audits a on a.source_record_id=l.record_id
 where a.patient_index_id=v_anchor.patient_id and a.status<>'archived' and (p_room is null or a.room_id=p_room) and aureka_system.has_quality_room_access(a.room_id)
 union all
 select 'consultation',a.id,l.record_id,6::bigint,a.consultation_at::date::text,'Tanggal konsultasi tercatat',a.match_status
 from links l join aureka_quality.igd_consultation_audits a on a.linked_quality_record_id=l.record_id
 where (p_room is null or p_room=6) and aureka_system.has_quality_room_access(6)
 ), page as (
 select e.*,m.name unit from events e left join public.master_rooms m on m.id=e.room_id
 order by e.event_date nulls last,e.kind,e.id limit 200
 )
 select jsonb_build_object('record_id',p_record_id,'room_id',p_room,'encounter_id',v_anchor.encounter_id,
 'basis','approved_exact_source_links_v1','admission_day',v_anchor.admission_day,'discharge_day',v_anchor.discharge_day,
 'total',(select count(*) from events),'events',coalesce((select jsonb_agg(to_jsonb(page) order by event_date nulls last,kind,id) from page),'[]'::jsonb))
 into v_result;
 return v_result;
end;$$;
revoke all on function public.aureka_approved_encounter_journey(uuid,bigint) from public,anon;
grant execute on function public.aureka_approved_encounter_journey(uuid,bigint) to authenticated;
comment on function public.aureka_approved_encounter_journey(uuid,bigint) is 'Authorized, exact source links for independently approved live canonical encounter. Dates retain source semantics; not a complete clinical event sequence. No raw clinical or SIMRS identifier fields.';
do $$begin
 begin perform public.aureka_approved_encounter_journey('00000000-0000-0000-0000-000000000000',null);raise exception 'unauthenticated journey unexpectedly allowed';exception when insufficient_privilege then null;end;
end$$;

