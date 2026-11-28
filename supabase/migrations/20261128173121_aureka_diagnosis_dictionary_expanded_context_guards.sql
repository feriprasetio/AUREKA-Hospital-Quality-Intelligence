-- Data-informed lexical proposals. Ambiguous abbreviations, obstetric timing,
-- procedures and uncertain diagnoses are left for contextual review.
insert into aureka_quality.nara_icd10_dictionary(diagnosis_key,diagnosis_label,icd10_code,icd10_title,code_set,mapping_status,validation_reference,review_note)
select aureka_quality.nara_normalize_diagnosis(v.term),upper(v.term),v.code,v.title,'WHO ICD-10 2019','proposed','https://icd.who.int/browse10/2019/en/','Historical lexical candidate only; verify full clinical context and combination coding.'
from (values
 ('oligohidramnion','O41.0','Oligohydramnios'),('oligohidramnion afi 1 8','O41.0','Oligohydramnios'),
 ('nstemi','I21.4','Acute subendocardial myocardial infarction'),('stemi inferior','I21.1','Acute transmural myocardial infarction of inferior wall'),
 ('anemia sedang','D64.9','Anaemia, unspecified'),('anemia berat','D64.9','Anaemia, unspecified'),
 ('vomitus','R11','Nausea and vomiting'),('vomitus profuse','R11','Nausea and vomiting'),('abdominal pain','R10.4','Other and unspecified abdominal pain'),
 ('peb','O14.1','Severe pre-eclampsia'),('preeklampsia','O14.9','Pre-eclampsia, unspecified'),
 ('obesitas','E66.9','Obesity, unspecified'),('dehidrasi ringan sedang','E86','Volume depletion'),('dehidrasi ringan sedang ec low intake','E86','Volume depletion'),
 ('ht','I10','Essential (primary) hypertension'),('ht st 1','I10','Essential (primary) hypertension'),('ht stage 2','I10','Essential (primary) hypertension'),
 ('diare cair akut','R19.7','Diarrhoea, unspecified'),('diare cair akut tanpa dehidrasi','R19.7','Diarrhoea, unspecified'),
 ('dm','E14.9','Unspecified diabetes mellitus without complications'),('dmt2','E11.9','Type 2 diabetes mellitus without complications'),
 ('uap','I20.0','Unstable angina'),('transaminitis','R74.0','Elevation of levels of transaminase and lactic acid dehydrogenase'),
 ('demam tifoid','A01.0','Typhoid fever'),('typhoid fever','A01.0','Typhoid fever'),
 ('bronkopneumonia','J18.0','Bronchopneumonia, unspecified'),('bronchopneumonia','J18.0','Bronchopneumonia, unspecified'),
 ('ckd std 5 on hd','N18.5','Chronic kidney disease, stage 5'),('ckd stage 5','N18.5','Chronic kidney disease, stage 5'),('ckd stage 4','N18.4','Chronic kidney disease, stage 4'),('ckd stage 3','N18.3','Chronic kidney disease, stage 3'),
 ('cholelitiasis','K80','Cholelithiasis'),('cholelithiasis','K80','Cholelithiasis'),
 ('morbili','B05.9','Measles without complication'),('gagal induksi','O61.9','Failed induction of labour, unspecified'),
 ('balanitis','N48.1','Balanoposthitis'),('dislipidemia','E78.5','Hyperlipidaemia, unspecified'),
 ('gagal nafas tipe 2','J96','Respiratory failure, not elsewhere classified'),('gagal napas tipe 2','J96','Respiratory failure, not elsewhere classified'),
 ('dispepsia syndrome','K30','Functional dyspepsia'),('dyspepsia syndrome','K30','Functional dyspepsia'),
 ('hiperpireksia','R50.9','Fever, unspecified'),('lbp','M54.5','Low back pain'),
 ('appendicitis','K37','Unspecified appendicitis'),('appendisitis','K37','Unspecified appendicitis'),('app akut','K35.8','Other and unspecified acute appendicitis'),
 ('bronkitis','J40','Bronchitis, not specified as acute or chronic'),('efusi pleura','J90','Pleural effusion, not elsewhere classified'),('trombositopenia','D69.6','Thrombocytopenia, unspecified'),
 ('pneumonia klinis membaik','J18.9','Pneumonia, unspecified'),('aub','N93.9','Abnormal uterine and vaginal bleeding, unspecified'),
 ('pid','N73.9','Female pelvic inflammatory disease, unspecified'),('bacterial infection','A49.9','Bacterial infection, unspecified'),
 ('vertigo perifer','H81.3','Other peripheral vertigo'),('dca tanpa dehidrasi','R19.7','Diarrhoea, unspecified'),
 ('diabetes mellitus type 2','E11.9','Type 2 diabetes mellitus without complications'),('dm type ii','E11.9','Type 2 diabetes mellitus without complications')
) v(term,code,title)
on conflict(diagnosis_key) do nothing;
-- Safe secondary split for explicit "dan/and" only if every component has
-- an exact known dictionary match, never blindly split compound conditions.
create or replace function aureka_quality.expand_clinical_diagnoses(p_text text)
returns table(term text,review_required boolean)
language plpgsql stable security invoker set search_path='' as $f$
declare r record; pieces text[]; v text;
begin
 for r in select * from aureka_quality.split_clinical_diagnoses(p_text) loop
  if not r.review_required and r.term !~* '(^|[^[:alnum:]])(susp|suspek|suspect(ed)?|ddx?|rule out|r/o|observasi|obs)([^[:alnum:]]|$)'
   and r.term !~ '[()]' and not exists(select 1 from aureka_quality.nara_icd10_dictionary d where d.diagnosis_key=aureka_quality.nara_normalize_diagnosis(r.term)) then
   pieces:=regexp_split_to_array(r.term,'[[:space:]]+(dan|and)[[:space:]]+','i');
   if cardinality(pieces)>1 and not exists(select 1 from unnest(pieces) p where not exists(select 1 from aureka_quality.nara_icd10_dictionary d where d.diagnosis_key=aureka_quality.nara_normalize_diagnosis(p) and d.mapping_status in ('proposed','validated') and d.icd10_code is not null)) then
    foreach v in array pieces loop term:=btrim(v);review_required:=false;return next;end loop;continue;
   end if;
  end if;
  term:=r.term;review_required:=r.review_required or r.term ~* '(^|[^[:alnum:]])(susp|suspek|suspect(ed)?|ddx?|rule out|r/o|observasi|obs)([^[:alnum:]]|$)';return next;
 end loop;
end;
$f$;
revoke all on function aureka_quality.expand_clinical_diagnoses(text) from public,anon,authenticated;
-- Update the source view, preserving its existing columns and privacy boundary.
create or replace view aureka_quality.historical_diagnosis_items with (security_invoker=true) as
 WITH doc AS (
         SELECT r.id,
            r.room_id,
            r.profile_year,
            r.patient_index_id,
            r.status,
            x.document
           FROM aureka_quality.quality_records r
             CROSS JOIN LATERAL ( SELECT DISTINCT btrim(u.v) AS document
                   FROM unnest(ARRAY[r.core_data ->> 'diagnosis'::text, r.subject_json ->> 'diagnosis'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Tegak'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Tegak'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa IGD'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa IGD'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Primer'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Primer'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Utama'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Utama'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Operasi'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Operasi'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Sekunder'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Sekunder'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosis Sekunder'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosis Sekunder'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosa Pasien'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosa Pasien'::text, (r.core_data -> 'form_fields'::text) ->> 'Diagnosis Medis'::text, (r.core_data -> 'form_data'::text) ->> 'Diagnosis Medis'::text]) u(v)
                  WHERE NULLIF(btrim(u.v), ''::text) IS NOT NULL) x
          WHERE r.measurement_grain = 'patient_episode'::text AND r.archived_at IS NULL AND r.status <> 'archived'::text
        ), split AS (
         SELECT d_1.id,
            d_1.room_id,
            d_1.profile_year,
            d_1.patient_index_id,
            d_1.status,
            t.term,
            t.review_required
           FROM doc d_1
             CROSS JOIN LATERAL aureka_quality.expand_clinical_diagnoses(d_1.document) t(term, review_required)
          WHERE NOT (EXISTS ( SELECT 1
                   FROM aureka_quality.patient_index p
                  WHERE p.patient_id = d_1.patient_index_id AND lower(btrim(p.nama_pasien)) = lower(btrim(t.term))))
        ), keys AS (
         SELECT split.id,
            split.room_id,
            split.profile_year,
            split.patient_index_id,
            split.status,
            aureka_quality.nara_normalize_diagnosis(split.term) AS diagnosis_key,
            min(split.term) AS term,
            bool_or(split.review_required) AS review_required
           FROM split
          GROUP BY split.id, split.room_id, split.profile_year, split.patient_index_id, split.status, (aureka_quality.nara_normalize_diagnosis(split.term))
        )
 SELECT k.id,
    k.room_id,
    k.profile_year,
    k.patient_index_id,
    k.status,
    k.diagnosis_key,
    k.term,
    k.review_required,
        CASE
            WHEN NOT k.review_required AND (d.mapping_status = ANY (ARRAY['validated'::text, 'proposed'::text])) AND d.icd10_code ~ '^[A-Z][0-9]{2}(\.[0-9])?$'::text THEN d.icd10_code
            ELSE NULL::text
        END AS icd10_code,
        CASE
            WHEN NOT k.review_required AND (d.mapping_status = ANY (ARRAY['validated'::text, 'proposed'::text])) THEN d.icd10_title
            ELSE NULL::text
        END AS icd10_title,
        CASE
            WHEN k.review_required THEN 'context_review'::text
            ELSE COALESCE(d.mapping_status, 'unmapped'::text)
        END AS coding_status
   FROM keys k
     LEFT JOIN aureka_quality.nara_icd10_dictionary d ON d.diagnosis_key = k.diagnosis_key;;
revoke all on aureka_quality.historical_diagnosis_items from public,anon,authenticated;
