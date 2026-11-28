-- Source verification also covers drafts, which remain explicitly draft.
insert into aureka_quality.historical_episode_evidence(record_id,patient_id,admission_day,discharge_day)
select id,patient_index_id,admission_day,discharge_day from aureka_quality.historical_record_candidates where episode_state='source_unique'
on conflict(record_id) do nothing;
insert into aureka_quality.historical_dpjp_evidence(record_id,staff_id,source_key_hash)
select id,staff_id,dpjp_hash from aureka_quality.historical_record_candidates where dpjp_state='source_exact'
on conflict(record_id) do nothing;
-- Split only explicit boundaries outside parentheses. Comma decimals and
-- causal/qualifying suffixes stay with their original condition.
create or replace function aureka_quality.split_clinical_diagnoses(p_text text)
returns table(term text,review_required boolean)
language plpgsql immutable security invoker set search_path='' as $f$
declare buf text:=''; ch text; nxt text; prev text; depth integer:=0; i integer; parts text[]:='{}'; part text; hold text:=''; uncertain boolean;
begin
 if p_text is null or length(btrim(p_text))<2 or length(p_text)>4000 then return;end if;
 if p_text ~ '[0-9]{6,}' or p_text ~* '(NIK|NO[. ]*RM|NOMOR REKAM MEDIS|MRN|TELP|TELEPON|EMAIL|NAMA PASIEN|ATAS NAMA|PASIEN BERNAMA)[[:space:]:#=-]' or p_text ~* '(^|[^[:alpha:]])(TN|NY|NN|BP|BAPAK|IBU)[.[:space:]]' then return;end if;
 uncertain:=p_text ~* '(^|[^[:alnum:]])(ddx?|diagnosis banding|diagnosa banding|suspek|suspect(ed)?|r/o|rule out|kemungkinan|belum pasti|negatif|disangkal|tidak ada)([^[:alnum:]]|$)';
 for i in 1..length(p_text) loop
  ch:=substr(p_text,i,1);nxt:=substr(p_text,i+1,1);prev:=case when i>1 then substr(p_text,i-1,1) else '' end;
  if ch='(' or ch='[' then depth:=depth+1;end if;
  if ch=')' or ch=']' then depth:=greatest(0,depth-1);end if;
  if depth=0 and (ch in (';',E'\n',E'\r','•') or (ch in (',','+') and not (prev ~ '[0-9]' and nxt ~ '[0-9]'))) then
    if btrim(buf)<>'' then parts:=array_append(parts,btrim(buf));end if;buf:='';
  else buf:=buf||ch;end if;
 end loop;
 if btrim(buf)<>'' then parts:=array_append(parts,btrim(buf));end if;
 foreach part in array parts loop
  part:=btrim(regexp_replace(part,'^[[:space:]]*([0-9]{1,2}[.)][[:space:]]+|[-*][[:space:]]+|diagnos[ai][[:space:]]+(utama|sekunder|primer|tambahan)[[:space:]]*:[[:space:]]*)','','i'));
  if part='' then continue;end if;
  if hold<>'' and part ~* '^(stage|stadium|grade|derajat|tipe|type|kelas|class|ec[.]?|e/c|a/i|due to|akibat|dengan|without|tanpa|post|status post)([[:space:]]|$)' then hold:=hold||' '||part;continue;end if;
  if hold<>'' then
    if length(hold) between 2 and 120 and hold ~ '[[:alpha:]]' then term:=hold;review_required:=uncertain or hold ~* '(^|[^[:alnum:]])(ddx?|suspek|suspect(ed)?|r/o|rule out)([^[:alnum:]]|$)';return next;end if;
  end if;
  hold:=part;
 end loop;
 if length(hold) between 2 and 120 and hold ~ '[[:alpha:]]' then term:=hold;review_required:=uncertain or hold ~* '(^|[^[:alnum:]])(ddx?|suspek|suspect(ed)?|r/o|rule out)([^[:alnum:]]|$)';return next;end if;
end;
$f$;
-- Exact lexical proposals, not encounter-level clinical validation or claims coding.
-- Preserve existing reviewed/rejected dictionary entries.
insert into aureka_quality.nara_icd10_dictionary(diagnosis_key,diagnosis_label,icd10_code,icd10_title,code_set,mapping_status,validation_reference,review_note)
select aureka_quality.nara_normalize_diagnosis(v.term),upper(v.term),v.code,v.title,'WHO ICD-10 2019','proposed','https://icd.who.int/browse10/2019/en/','Exact lexical proposal; verify context, combination codes and complications before official coding.'
from (values
 ('hipertensi','I10','Essential (primary) hypertension'),('hypertension','I10','Essential (primary) hypertension'),('hipertensi esensial','I10','Essential (primary) hypertension'),('essential hypertension','I10','Essential (primary) hypertension'),
 ('dm tipe 2','E11.9','Type 2 diabetes mellitus without complications'),('dm type 2','E11.9','Type 2 diabetes mellitus without complications'),('diabetes melitus tipe 2','E11.9','Type 2 diabetes mellitus without complications'),('diabetes mellitus tipe 2','E11.9','Type 2 diabetes mellitus without complications'),('dm type ii','E11.9','Type 2 diabetes mellitus without complications'),('dm tipe ii','E11.9','Type 2 diabetes mellitus without complications'),('dm 2','E11.9','Type 2 diabetes mellitus without complications'),
 ('pneumonia','J18.9','Pneumonia, unspecified'),('anemia','D64.9','Anaemia, unspecified'),('anaemia','D64.9','Anaemia, unspecified'),
 ('ckd','N18.9','Chronic kidney disease, unspecified'),('chronic kidney disease','N18.9','Chronic kidney disease, unspecified'),('gagal ginjal kronik','N18.9','Chronic kidney disease, unspecified'),
 ('aki','N17.9','Acute kidney failure, unspecified'),('acute kidney injury','N17.9','Acute kidney failure, unspecified'),('gagal ginjal akut','N17.9','Acute kidney failure, unspecified'),
 ('stroke iskemik','I63.9','Cerebral infarction, unspecified'),('stroke ischemic','I63.9','Cerebral infarction, unspecified'),('stroke non hemoragik','I63.9','Cerebral infarction, unspecified'),
 ('asma','J45.9','Asthma, unspecified'),('asthma','J45.9','Asthma, unspecified'),('ppok','J44.9','Chronic obstructive pulmonary disease, unspecified'),('copd','J44.9','Chronic obstructive pulmonary disease, unspecified'),
 ('hipokalemia','E87.6','Hypokalaemia'),('hypokalemia','E87.6','Hypokalaemia'),('hiponatremia','E87.1','Hypo-osmolality and hyponatraemia'),('hyponatremia','E87.1','Hypo-osmolality and hyponatraemia'),('hiperkalemia','E87.5','Hyperkalaemia'),('hyperkalemia','E87.5','Hyperkalaemia'),
 ('isk','N39.0','Urinary tract infection, site not specified'),('infeksi saluran kemih','N39.0','Urinary tract infection, site not specified'),('uti','N39.0','Urinary tract infection, site not specified'),
 ('dyspepsia','K30','Functional dyspepsia'),('dispepsia','K30','Functional dyspepsia'),('vertigo','R42','Dizziness and giddiness'),
 ('sepsis','A41.9','Sepsis, unspecified'),('tuberkulosis paru','A16.2','Tuberculosis of lung, without mention of bacteriological or histological confirmation'),
 ('gagal jantung kongestif','I50.0','Congestive heart failure'),('congestive heart failure','I50.0','Congestive heart failure'),('chf','I50.0','Congestive heart failure'),
 ('nyeri dada','R07.4','Chest pain, unspecified'),('demam','R50.9','Fever, unspecified'),('febris','R50.9','Fever, unspecified'),('dehidrasi','E86','Volume depletion'),
 ('diare','R19.7','Diarrhoea, unspecified'),('konstipasi','K59.0','Constipation'),('constipation','K59.0','Constipation'),('gastritis','K29.7','Gastritis, unspecified'),('hipoglikemia','E16.2','Hypoglycaemia, unspecified')
) v(term,code,title)
on conflict(diagnosis_key) do nothing;
-- All explicitly recorded diagnoses (primary/secondary fields kept independent).
create or replace view aureka_quality.historical_diagnosis_items with (security_invoker=true) as
with doc as (
 select r.id,r.room_id,r.profile_year,r.patient_index_id,r.status,
  x.document
 from aureka_quality.quality_records r
 cross join lateral (
   select distinct btrim(v) document from unnest(array[r.core_data->>'diagnosis',r.subject_json->>'diagnosis',
    r.core_data->'form_fields'->>'Diagnosa Tegak',r.core_data->'form_data'->>'Diagnosa Tegak',r.core_data->'form_fields'->>'Diagnosa IGD',r.core_data->'form_data'->>'Diagnosa IGD',
    r.core_data->'form_fields'->>'Diagnosa Primer',r.core_data->'form_data'->>'Diagnosa Primer',r.core_data->'form_fields'->>'Diagnosa Utama',r.core_data->'form_data'->>'Diagnosa Utama',
    r.core_data->'form_fields'->>'Diagnosa',r.core_data->'form_data'->>'Diagnosa',r.core_data->'form_fields'->>'Diagnosa Operasi',r.core_data->'form_data'->>'Diagnosa Operasi',
    r.core_data->'form_fields'->>'Diagnosa Sekunder',r.core_data->'form_data'->>'Diagnosa Sekunder',r.core_data->'form_fields'->>'Diagnosis Sekunder',r.core_data->'form_data'->>'Diagnosis Sekunder',
    r.core_data->'form_fields'->>'Diagnosa Pasien',r.core_data->'form_data'->>'Diagnosa Pasien',r.core_data->'form_fields'->>'Diagnosis Medis',r.core_data->'form_data'->>'Diagnosis Medis']) u(v)
   where nullif(btrim(v),'') is not null
 ) x
 where r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived'
), split as (
 select d.id,d.room_id,d.profile_year,d.patient_index_id,d.status,t.term,t.review_required
 from doc d cross join lateral aureka_quality.split_clinical_diagnoses(d.document) t
 where not exists(select 1 from aureka_quality.patient_index p where p.patient_id=d.patient_index_id and lower(btrim(p.nama_pasien))=lower(btrim(t.term)))
), keys as (
 select id,room_id,profile_year,patient_index_id,status,aureka_quality.nara_normalize_diagnosis(term) diagnosis_key,min(term) term,bool_or(review_required) review_required
 from split group by 1,2,3,4,5,6
)
select k.id,k.room_id,k.profile_year,k.patient_index_id,k.status,k.diagnosis_key,k.term,k.review_required,
 case when not k.review_required and d.mapping_status in ('validated','proposed') and d.icd10_code ~ '^[A-Z][0-9]{2}(\.[0-9])?$' then d.icd10_code end icd10_code,
 case when not k.review_required and d.mapping_status in ('validated','proposed') then d.icd10_title end icd10_title,
 case when k.review_required then 'context_review' else coalesce(d.mapping_status,'unmapped') end coding_status
from keys k left join aureka_quality.nara_icd10_dictionary d on d.diagnosis_key=k.diagnosis_key;
revoke all on aureka_quality.historical_diagnosis_items from public,anon,authenticated;
-- Case mix is descriptive, multi-label, and not a risk-adjusted performance score.
create or replace function public.aureka_multidiagnosis_case_mix(p_year integer,p_room bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare v_result jsonb;
begin
 if auth.uid() is null or not coalesce(aureka_system.password_rotation_complete(),false)
 or not coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 or p_year is null or p_year not between 2000 and 2100
 or not exists(select 1 from public.master_rooms m where m.is_active and (p_room is null or m.id=p_room) and aureka_system.has_quality_room_access(m.id))
 then raise exception 'Akses analitik diagnosis ditolak.' using errcode='42501';end if;
 with records as materialized (
  select r.id,r.room_id,r.status,r.patient_index_id from aureka_quality.quality_records r
  where r.profile_year=p_year and r.measurement_grain='patient_episode' and r.archived_at is null and r.status<>'archived' and (p_room is null or r.room_id=p_room) and aureka_system.has_quality_room_access(r.room_id)
 ), items as materialized (
  select d.* from aureka_quality.historical_diagnosis_items d join records r on r.id=d.id
 ), evidence as materialized (
  select e.id,e.episode_id,e.admission_day,e.discharge_day from aureka_quality.historical_verified_evidence e join records r on r.id=e.id where e.episode_id is not null
 ), codes as (
  select id,icd10_code,min(icd10_title) title,bool_or(coding_status='validated') validated
  from items where icd10_code is not null group by 1,2
 ), per_record as (
  select id,count(*) terms,count(distinct icd10_code) codes from items group by id
 ), grouped as (
  select c.icd10_code code,min(c.title) title,count(*) n,count(*) filter(where c.validated) validated_n,count(*) filter(where not c.validated) proposed_n,
  count(e.episode_id) closed_n,
  round(avg((e.discharge_day-e.admission_day)::numeric),2) mean_los,
  round((percentile_cont(.5) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) median_los,
  round((percentile_cont(.25) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) p25_los,
  round((percentile_cont(.75) within group(order by e.discharge_day-e.admission_day) filter(where e.episode_id is not null))::numeric,2) p75_los
  from codes c left join evidence e on e.id=c.id group by c.icd10_code having count(*)>=5
 ), unit_groups as (
  select m.name unit,c.icd10_code code,count(*) n,count(e.episode_id) closed_n,
   round(avg((e.discharge_day-e.admission_day)::numeric),2) mean_los
  from codes c join records r on r.id=c.id join public.master_rooms m on m.id=r.room_id left join evidence e on e.id=c.id
  group by m.name,c.icd10_code having count(*)>=5 order by count(*) desc,m.name,c.icd10_code limit 100
 )
 select jsonb_build_object('year',p_year,'room_id',p_room,'records',(select count(*) from records),
 'records_with_terms',(select count(*) from per_record),'terms',(select count(*) from items),
 'records_multi_diagnosis',(select count(*) from per_record where terms>1),
 'coded_records',(select count(*) from per_record where codes>0),
 'coded_terms',(select count(*) from items where icd10_code is not null),
 'validated_terms',(select count(*) from items where icd10_code is not null and coding_status='validated'),
 'proposed_terms',(select count(*) from items where icd10_code is not null and coding_status='proposed'),
 'context_review_terms',(select count(*) from items where review_required),
 'unmapped_terms',(select count(*) from items where icd10_code is null and not review_required),
 'closed_source_verified',(select count(*) from evidence),
 'multi_code_records',(select count(*) from per_record where codes>1),
 'top_codes',coalesce((select jsonb_agg(jsonb_build_object('code',code,'title',title,'n',n,'validated_n',validated_n,'proposed_n',proposed_n,'closed_n',closed_n,
 'mean_los',case when closed_n>=5 then mean_los end,'median_los',case when closed_n>=5 then median_los end,'p25_los',case when closed_n>=5 then p25_los end,'p75_los',case when closed_n>=5 then p75_los end) order by n desc,code) from (select * from grouped order by n desc,code limit 50) g),'[]'),
 'unit_groups',coalesce((select jsonb_agg(jsonb_build_object('unit',unit,'code',code,'n',n,'closed_n',closed_n,'mean_los',case when closed_n>=5 then mean_los end) order by n desc,unit,code) from unit_groups),'[]'),
 'minimum_group',5,'basis','all_nonarchived_records_including_unvalidated','method','multi_label_descriptive_v1')
 into v_result;
 return v_result;
end;
$f$;
revoke all on function public.aureka_multidiagnosis_case_mix(integer,bigint) from public,anon;
grant execute on function public.aureka_multidiagnosis_case_mix(integer,bigint) to authenticated;
-- Per-doctor historical evidence can be consumed by care patterns without
-- turning a source match into an official OPPE attribution.
create or replace function aureka_quality.historical_dpjp_for_scope(p_year integer,p_room bigint)
returns table(record_id uuid,staff_id uuid)
language sql stable security definer set search_path='' as $f$
 select e.id,e.historical_staff_id from aureka_quality.historical_verified_evidence e
 where auth.uid() is not null and coalesce(aureka_system.password_rotation_complete(),false) and coalesce(public.aureka_has_permission('hr.read.performance'),false)
 and coalesce(public.aureka_has_permission('quality.read.aggregate'),false)
 and e.profile_year=p_year and (p_room is null or e.room_id=p_room) and aureka_system.has_quality_room_access(e.room_id) and e.historical_staff_id is not null
$f$;
revoke all on function aureka_quality.historical_dpjp_for_scope(integer,bigint) from public,anon;
grant execute on function aureka_quality.historical_dpjp_for_scope(integer,bigint) to authenticated;
