create or replace function aureka_quality.clinical_pathway_procedure_match(p_template_code text,p_procedure text,p_cancelled text)
returns boolean language sql immutable security invoker set search_path=pg_catalog as $procedure$
with x as (select trim(regexp_replace(lower(coalesce(p_procedure,'')),'[^a-z0-9]+',' ','g')) words)
select coalesce(
  lower(trim(coalesce(p_cancelled,''))) in ('','tidak','no','false','0','tidak batal')
  and words !~ '(^| )(batal|cancel|cancelled|canceled|tidak jadi|ditunda|bukan|riwayat|suspek)( |$)'
  and case p_template_code
    when 'mastektomi-c50-9' then words ~ '(^| )(mastektomi|mastectomy)( |$)'
    when 'histerektomi-z90-710-z90-711' then words ~ '(^| )(histerektomi|hysterectomy)( |$)'
    when 'sectio-caesarea-elektif-o82-0' then words ~ '(^| )(sectio caesarea elektif|seksio sesarea elektif|sectio cesarea elektif|sc elektif|elektif sc|elective caesarean|elective cesarean)( |$)' and words !~ '(^| )(cito|emergency|darurat|emergensi)( |$)'
    else false end, false)
from x;
$procedure$;
revoke all on function aureka_quality.clinical_pathway_procedure_match(text,text,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.aureka_clinical_pathway_patient_candidates(p_template_code text, p_room_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(source_quality_record_id uuid, patient_index_id uuid, medical_record_no text, patient_name text, sex text, date_of_birth date, admission_date date, discharge_date date, unit_id bigint, unit_name text, dpjp text, diagnosis text, match_status text, existing_audit_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'aureka_quality', 'aureka_system', 'auth'
AS $function$
declare
  v_template aureka_quality.clinical_pathway_templates%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Autentikasi diperlukan.' using errcode='42501';
  end if;

  select * into v_template
  from aureka_quality.clinical_pathway_templates t
  where t.code = p_template_code and t.status = 'published'
  limit 1;

  if not found then
    raise exception 'Format Clinical Pathway tidak ditemukan atau belum diterbitkan.' using errcode='P0002';
  end if;

  return query
  select
    qr.id,
    qr.patient_index_id,
    pi.no_rm,
    coalesce(nullif(trim(pi.nama_pasien),''), qr.core_data->'form_fields'->>'Nama Pasien',''),
    coalesce(pi.jenis_kelamin,''),
    pi.tanggal_lahir,
    coalesce(nullif(substr(qr.core_data->>'admission_at',1,10),'')::date, qr.record_date),
    nullif(substr(qr.core_data->>'discharge_at',1,10),'')::date,
    qr.room_id,
    coalesce(mr.name, qr.core_data->'form_fields'->>'unit_name','Unit tidak tercatat'),
    coalesce(nullif(trim(qr.core_data->'form_fields'->>'DPJP'),''),'Belum tercatat'),
    case when proc.procedure_match then concat_ws(' · ',nullif(dx.diagnosis,''),'Tindakan: ' || (qr.core_data->'form_fields'->>'Jenis Tindakan')) else dx.diagnosis end,
    matched.match_status,
    ca.id
  from aureka_quality.quality_records qr
  join aureka_quality.patient_index pi on pi.patient_id=qr.patient_index_id
  left join public.master_rooms mr on mr.id=qr.room_id
  cross join lateral (
    select coalesce(nullif(trim(qr.core_data->'form_fields'->>'Diagnosa Tegak'),''),
      nullif(trim(qr.core_data->'form_fields'->>'Diagnosa Operasi'),''),
      nullif(trim(qr.core_data->'form_fields'->>'Diagnosa'),''),'') as diagnosis
  ) dx
  cross join lateral (
    select aureka_quality.clinical_pathway_procedure_match(
      v_template.code, qr.core_data->'form_fields'->>'Jenis Tindakan',
      qr.core_data->'form_fields'->>'Batal Operasi'
    ) as procedure_match
  ) proc
  cross join lateral (
    select coalesce(
      aureka_quality.clinical_pathway_candidate_match(v_template.code,v_template.name,v_template.icd10,dx.diagnosis),
      case when proc.procedure_match then 'possible_name_match' end
    ) as match_status
  ) matched
  left join lateral (
    select a.id
    from aureka_quality.clinical_pathway_audits a
    where a.source_quality_record_id=qr.id
      and a.template_code=p_template_code
      and a.status <> 'archived'
    order by a.created_at desc
    limit 1
  ) ca on true
  where qr.patient_index_id is not null
    and qr.measurement_grain='patient_episode'
    and qr.archived_at is null
    and qr.status <> 'archived'
    and aureka_system.has_quality_room_access(qr.room_id)
    and (p_room_id is null or qr.room_id=p_room_id)
    and matched.match_status is not null
  order by coalesce(qr.record_date,qr.period_start) desc nulls last, qr.created_at desc
  limit 250;
end;
$function$;
do $regression$
begin
 if not aureka_quality.clinical_pathway_procedure_match('sectio-caesarea-elektif-o82-0','SC elektif',null)
 or aureka_quality.clinical_pathway_procedure_match('sectio-caesarea-elektif-o82-0','SC',null)
 or aureka_quality.clinical_pathway_procedure_match('sectio-caesarea-elektif-o82-0','SC elektif emergency',null)
 or aureka_quality.clinical_pathway_procedure_match('sectio-caesarea-elektif-o82-0','SC elektif','Ya')
 or aureka_quality.clinical_pathway_procedure_match('mastektomi-c50-9','laparotomi',null)
 or aureka_quality.clinical_pathway_procedure_match('mastektomi-c50-9','kanker payudara',null)
 or not aureka_quality.clinical_pathway_procedure_match('mastektomi-c50-9','Mastectomy',null)
 or not aureka_quality.clinical_pathway_procedure_match('histerektomi-z90-710-z90-711','Histerektomi',null)
 or aureka_quality.clinical_pathway_procedure_match('stroke-ischemic-i63','SC elektif',null)
 then raise exception 'Clinical pathway procedure matching regression'; end if;
end
$regression$;
