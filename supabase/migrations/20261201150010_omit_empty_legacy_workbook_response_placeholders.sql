-- Filter placeholders at the three legacy workbook persistence boundaries.
-- Their complete input payload is still checked before the save loop.
-- Keep the blank source cell provenance and the ordinary record-review status.
DO $migration$
DECLARE
  v_function text;
  v_definition text;
  v_call text := 'v_record_id := aureka_quality.save_quality_logbook(';
  v_filter text := $body$
      WITH response_slots AS (
        SELECT item.response,
               item.source_order,
               profile.code,
               (
                 profile.code IS NOT NULL
                 AND item.response->>'review_status' = 'pending'
                 AND CASE WHEN jsonb_typeof(item.response->'raw_value') = 'object' THEN
                   (item.response->'raw_value') ?& ARRAY['answer','code','match_status','source_value']
                   AND (item.response->'raw_value') - ARRAY[
                     'answer','code','match_status','source_value','source_match_method'
                   ] = '{}'::jsonb
                 ELSE false END
                 AND item.response #>> '{raw_value,match_status}' = 'missing'
                 AND coalesce(item.response #>> '{raw_value,source_match_method}', 'unmapped') = 'unmapped'
                 AND nullif(btrim(item.response->>'response_label'), '') IS NULL
                 AND item.response->>'response_code' IS NULL
                 AND nullif(btrim(item.response->>'other_text'), '') IS NULL
                 AND item.response #>> '{raw_value,answer}' = ''
                 AND item.response #> '{raw_value,code}' = 'null'::jsonb
                 AND item.response #>> '{raw_value,source_value}' = ''
                 AND v_payload #>> ARRAY['core_data','source_import','source_indicator_values',profile.code] = ''
                 AND v_payload #> ARRAY['core_data','indicator_values',profile.code] = item.response->'raw_value'
               ) IS TRUE AS omit
          FROM jsonb_array_elements(v_row->'responses') WITH ORDINALITY AS item(response, source_order)
          LEFT JOIN aureka_quality.indicator_profiles AS profile
            ON profile.id = (item.response->>'indicator_id')::uuid
           AND profile.room_id = (v_payload->>'room_id')::bigint
           AND profile.profile_year = (v_payload->>'profile_year')::integer
      ), filtered AS (
        SELECT jsonb_agg(response ORDER BY source_order) FILTER (WHERE NOT omit) AS responses,
               array_agg(code) FILTER (WHERE omit) AS omitted_codes
          FROM response_slots
      )
      SELECT jsonb_set(v_row, '{responses}', coalesce(responses, '[]'::jsonb)),
             CASE WHEN omitted_codes IS NULL THEN v_payload ELSE
               jsonb_set(v_payload, '{core_data,indicator_values}',
                 (v_payload #> '{core_data,indicator_values}') - omitted_codes)
             END
        INTO v_row, v_payload
        FROM filtered;

      $body$;
BEGIN
  FOREACH v_function IN ARRAY ARRAY[
    'aureka_quality.import_gizi_logbook_batch(jsonb)',
    'aureka_quality.import_igd_logbook_batch(jsonb)',
    'aureka_quality.import_laboratorium_logbook_batch(jsonb)'
  ] LOOP
    v_definition := pg_get_functiondef(v_function::regprocedure);
    IF (length(v_definition) - length(replace(v_definition, v_call, ''))) / length(v_call) <> 1
       OR position('v_row->''responses''' IN substr(v_definition, position(v_call IN v_definition), 220)) = 0 THEN
      RAISE EXCEPTION 'Workbook save boundary changed for %', v_function;
    END IF;

    EXECUTE replace(v_definition, v_call, v_filter || v_call);
  END LOOP;
END;
$migration$;
