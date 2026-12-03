CREATE OR REPLACE FUNCTION aureka_quality.spm_quality_source_summary(p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '30s'
AS $function$
DECLARE
  v_role text := aureka_system.current_role_code();
  v_visite jsonb;
  v_falls jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.' USING ERRCODE='28000';
  END IF;

  IF COALESCE(v_role,'') NOT IN ('ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR') THEN
    RAISE EXCEPTION 'Akses ringkasan sumber SPM tidak diberikan.' USING ERRCODE='42501';
  END IF;

  IF p_year IS NULL OR p_year NOT BETWEEN 1900 AND 2200 THEN
    RAISE EXCEPTION 'Tahun pengukuran SPM tidak valid.' USING ERRCODE='22023';
  END IF;

  WITH source_profiles(room_id,indicator_code) AS (
    VALUES
      (14::bigint,'14.4'::text),
      (18::bigint,'18.4'::text),
      (19::bigint,'19.8'::text),
      (20::bigint,'20.8'::text),
      (22::bigint,'22.7'::text),
      (23::bigint,'23.5'::text),
      (24::bigint,'24.8'::text),
      (25::bigint,'25.12'::text),
      (26::bigint,'26.7'::text),
      (27::bigint,'27.9'::text),
      (37::bigint,'37.6'::text)
  ),
  monthly AS (
    SELECT
      EXTRACT(MONTH FROM qr.record_date)::integer AS month,
      COUNT(*)::integer AS denominator,
      COUNT(*) FILTER (
        WHERE response.value->>'code'='1'
          AND (response.value->>'answer'='Visite Hari Kerja (06.00-14.00)' OR (response.value->>'resolution_action'='source_text_code' AND response.value->>'review_status'='classified' AND response.value->>'numerator'='true'))
          AND COALESCE(response.value->>'mapping_status','mapped')
            NOT IN ('source_code_conflict','ambiguous_master','not_in_master')
      )::integer AS numerator
    FROM aureka_quality.quality_records qr
    JOIN source_profiles s ON s.room_id=qr.room_id
    CROSS JOIN LATERAL (
      SELECT qr.core_data->'indicator_values'->s.indicator_code AS value
    ) response
    WHERE qr.profile_year=p_year
      AND qr.record_date >= make_date(p_year,1,1)
      AND qr.record_date < make_date(p_year+1,1,1)
      AND qr.status IN ('ready','validated')
      AND qr.measurement_grain='patient_episode'
      AND response.value IS NOT NULL
      AND NOT (coalesce(response.value->>'resolution_action','')='source_text_exclusion' AND coalesce(response.value->>'review_status','')='classified' AND coalesce(response.value->>'eligible','')='false' AND coalesce(response.value->>'denominator','')='false')
    GROUP BY EXTRACT(MONTH FROM qr.record_date)
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'month',m.month,
      'numerator',COALESCE(x.numerator,0),
      'denominator',COALESCE(x.denominator,0)
    ) ORDER BY m.month
  ),'[]'::jsonb)
  INTO v_visite
  FROM generate_series(1,12) AS m(month)
  LEFT JOIN monthly x ON x.month=m.month;

  WITH monthly AS (
    SELECT
      EXTRACT(MONTH FROM qr.record_date)::integer AS month,
      COUNT(*)::integer AS denominator
    FROM aureka_quality.quality_records qr
    WHERE qr.profile_year=p_year
      AND qr.record_date >= make_date(p_year,1,1)
      AND qr.record_date < make_date(p_year+1,1,1)
      AND qr.room_id = ANY(ARRAY[14,18,19,20,22,23,24,25,26,27,37]::bigint[])
      AND qr.status IN ('ready','validated')
      AND qr.measurement_grain='patient_episode'
    GROUP BY EXTRACT(MONTH FROM qr.record_date)
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'month',m.month,
      'denominator',COALESCE(x.denominator,0)
    ) ORDER BY m.month
  ),'[]'::jsonb)
  INTO v_falls
  FROM generate_series(1,12) AS m(month)
  LEFT JOIN monthly x ON x.month=m.month;

  RETURN jsonb_build_object('visite',v_visite,'falls',v_falls);
END;
$function$
;
NOTIFY pgrst, 'reload schema';
