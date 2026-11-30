SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
CREATE TEMP TABLE perf_diagnosis_view_check(expected text) ON COMMIT DROP;
INSERT INTO perf_diagnosis_view_check SELECT md5(coalesce(string_agg(md5(row_to_json(v)::text),'' ORDER BY v.id,v.diagnosis_key),'')) FROM aureka_quality.historical_diagnosis_items v;
CREATE OR REPLACE VIEW aureka_quality.historical_diagnosis_items WITH(security_invoker=true) AS
WITH source_docs AS (
 SELECT r.id,r.room_id,r.profile_year,r.patient_index_id,r.status,p.diagnosis_documents
 FROM aureka_quality.quality_records r JOIN aureka_private.episode_diagnosis_read_projection p ON p.record_id=r.id
 WHERE r.measurement_grain='patient_episode' AND r.archived_at IS NULL AND r.status<>'archived'
 UNION ALL
 SELECT r.id,r.room_id,r.profile_year,r.patient_index_id,r.status,p.diagnosis_documents
 FROM aureka_quality.quality_records r CROSS JOIN LATERAL aureka_private.project_episode_diagnosis(r.core_data,r.subject_json) p
 WHERE r.measurement_grain='patient_episode' AND r.archived_at IS NULL AND r.status<>'archived'
 AND NOT EXISTS(SELECT 1 FROM aureka_private.episode_diagnosis_read_projection x WHERE x.record_id=r.id)
), doc AS (
 SELECT r.id,r.room_id,r.profile_year,r.patient_index_id,r.status,x.document
 FROM source_docs r CROSS JOIN LATERAL (SELECT DISTINCT btrim(u.v) AS document FROM unnest(r.diagnosis_documents) u(v)
 WHERE nullif(btrim(u.v),'') IS NOT NULL) x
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
     LEFT JOIN aureka_quality.nara_icd10_dictionary d ON d.diagnosis_key = k.diagnosis_key;
DO $verify$
DECLARE actual text;
BEGIN
 SELECT md5(coalesce(string_agg(md5(row_to_json(v)::text),'' ORDER BY v.id,v.diagnosis_key),'')) INTO actual FROM aureka_quality.historical_diagnosis_items v;
 IF actual IS DISTINCT FROM (SELECT expected FROM perf_diagnosis_view_check) THEN RAISE EXCEPTION 'Historical diagnosis items changed'; END IF;
END $verify$;
