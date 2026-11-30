CREATE OR REPLACE FUNCTION public.aureka_encounter_review_state(p_record_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 'can_propose',coalesce(v_can and aureka_system.is_superadmin() and v_link.id is null and v_source.status='validated' and v_source.episode_state in ('source_unique','repeated_key'),false),
 'can_review',coalesce(v_can and v_live and v_link.status='pending' and v_link.proposed_by<>auth.uid(),false),
 'can_reject',coalesce(v_can and v_link.status='pending' and v_link.proposed_by<>auth.uid(),false),
 'can_withdraw',coalesce(v_can and v_link.status='approved',false));
end;
$function$
;

