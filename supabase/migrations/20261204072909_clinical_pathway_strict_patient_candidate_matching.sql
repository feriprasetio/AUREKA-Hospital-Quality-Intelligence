create or replace function aureka_quality.clinical_pathway_candidate_match(p_template_code text,p_template_name text,p_icd10 text,p_diagnosis text)
returns text language sql immutable security invoker set search_path=pg_catalog as $match$
with normalized as (
 select upper(coalesce(p_diagnosis,'')) as diagnosis,
 trim(regexp_replace(lower(coalesce(p_diagnosis,'')),'[^a-z0-9]+',' ','g')) as words,
 trim(regexp_replace(lower(coalesce(p_template_name,'')),'[^a-z0-9]+',' ','g')) as template_words
), codes as (
 select replace(m[1],'.','') as code from regexp_matches(upper(coalesce(p_icd10,'')),'\m([A-Z][0-9]{2}(?:\.?[A-Z0-9]{1,4})?)\M','g') as m
), diagnosis_codes as (
 select replace(m[1],'.','') as code from normalized n cross join lateral regexp_matches(n.diagnosis,'\m([A-Z][0-9]{2}(?:\.?[A-Z0-9]{1,4})?)\M','g') as m
)
select case
 when n.words='' then null
 when n.words ~ '(^| )(suspek|suspect|rule out|r o|dd|d d|diagnosis banding|tidak ada|bukan|negatif|riwayat)( |$)' then null
 when exists(select 1 from codes c join diagnosis_codes d on d.code=c.code or (length(c.code)=3 and left(d.code,3)=c.code)) then 'possible_code_match'
 when n.template_words<>'' and strpos(' '||n.words||' ',' '||n.template_words||' ')>0 then 'possible_name_match'
 when case p_template_code
  when 'mastektomi-c50-9' then n.words ~ '(^| )(mastektomi|mastectomy|kanker payudara|ca mammae|ca mamae|carcinoma mammae|carcinoma payudara|karsinoma payudara|breast cancer)( |$)'
  when 'histerektomi-z90-710-z90-711' then n.words ~ '(^| )(histerektomi|hysterectomy)( |$)'
  when 'sectio-caesarea-elektif-o82-0' then n.words ~ '(^| )(sectio caesarea elektif|seksio sesarea elektif|sectio cesarea elektif|sc elektif|elektif sc|elective caesarean|elective cesarean)( |$)'
  when 'soft-tissue-tumor-d21-9' then n.words ~ '(^| )(soft tissue tumou?r|tumor jaringan lunak|stt)( |$)'
  when 'stroke-haemoragic-i61-9' then n.words ~ '(^| )(stroke (hemoragik|hemoragic|haemorrhagic|hemorrhagic|hemoragis|haemoragik|haemoragic)|perdarahan intraserebral|intracerebral hemorrhage|intracerebral haemorrhage)( |$)'
  when 'stroke-ischemic-i63' then n.words ~ '(^| )(stroke (iskemik|ischemic|ischaemic|non hemoragik|non hemorrhagic|non haemorrhagic|infark)|infark serebral|cerebral infarction|snh)( |$)'
  when 'dbd-warning-sign-a91' then n.words ~ '(^| )(dbd|demam berdarah dengue|dengue hemorrhagic fever|dengue haemorrhagic fever|dhf)( |$)'
  when 'asfiksia-bayi-baru-lahir-p21-9' then n.words ~ '(^| )(asfiksia|asphyxia) (ringan|sedang|neonatal|neonatus|bayi|lahir|perinatal|birth)( |$)' and n.words !~ '(^| )(berat|severe)( |$)'
  else false end then 'possible_name_match'
 else null end from normalized n;
$match$;
revoke all on function aureka_quality.clinical_pathway_candidate_match(text,text,text,text) from public, anon, authenticated;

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
    dx.diagnosis,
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
    select aureka_quality.clinical_pathway_candidate_match(v_template.code,v_template.name,v_template.icd10,dx.diagnosis) as match_status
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
declare failed_count int;
begin
 select count(*) into failed_count from (values
 ('mastektomi-c50-9','Mastektomi','C50.9','kista ovarium',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','fatty liver',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','CKD on HD',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','colic abdomen ec adhesi',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','selulitis DM pedis',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','cholelithiasis',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','C509','possible_code_match'),
 ('mastektomi-c50-9','Mastektomi','C50.9','C50.90',null),
 ('mastektomi-c50-9','Mastektomi','C50.9','Ca mammae','possible_name_match'),
 ('mastektomi-c50-9','Mastektomi','C50.9','suspek ca mammae',null),
 ('histerektomi-z90-710-z90-711','Histerektomi','Z90.710 - Z90.711','Z90.711','possible_code_match'),
 ('histerektomi-z90-710-z90-711','Histerektomi','Z90.710 - Z90.711','kista ovarium',null),
 ('stroke-ischemic-i63','STROKE ISCHEMIC','I63','I63.9','possible_code_match'),
 ('stroke-ischemic-i63','STROKE ISCHEMIC','I63','stroke hemoragik',null),
 ('stroke-haemoragic-i61-9','STROKE HAEMORAGIC','I61.9','stroke non hemoragik',null),
 ('stroke-haemoragic-i61-9','STROKE HAEMORAGIC','I61.9','stroke hemoragik','possible_name_match'),
 ('sectio-caesarea-elektif-o82-0','Sectio Caesarea Elektif','O82.0','SC emergency',null),
 ('sectio-caesarea-elektif-o82-0','Sectio Caesarea Elektif','O82.0','SC elektif','possible_name_match'),
 ('soft-tissue-tumor-d21-9','Soft Tissue Tumor','D21.9','STT','possible_name_match'),
 ('soft-tissue-tumor-d21-9','Soft Tissue Tumor','D21.9','mastitis',null),
 ('dbd-warning-sign-a91','Demam Berdarah Dengue dengan Warning Sign','A91','DBD','possible_name_match'),
 ('dbd-warning-sign-a91','Demam Berdarah Dengue dengan Warning Sign','A91','demam tifoid',null),
 ('asfiksia-bayi-baru-lahir-p21-9','Asfiksia Ringan-Sedang pada Bayi Baru Lahir','P21.9','asfiksia sedang','possible_name_match'),
 ('asfiksia-bayi-baru-lahir-p21-9','Asfiksia Ringan-Sedang pada Bayi Baru Lahir','P21.9','asfiksia berat',null),
 ('new-cp','Pneumonia','J18.9','',null),
 ('new-cp','Pneumonia','J18.9','pneumonia','possible_name_match'),
 ('new-cp','Pneumonia','J18.9','bronkitis',null)
 ) t(code,name,icd,diagnosis,expected)
 where aureka_quality.clinical_pathway_candidate_match(t.code,t.name,t.icd,t.diagnosis) is distinct from t.expected;
 if failed_count<>0 then raise exception 'Clinical pathway candidate regression: % failure(s)',failed_count; end if;
end
$regression$;
