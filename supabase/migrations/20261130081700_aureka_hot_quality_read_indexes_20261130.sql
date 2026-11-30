SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
CREATE INDEX IF NOT EXISTS quality_records_year_created_id_read_idx
ON aureka_quality.quality_records (profile_year, created_at DESC, id ASC)
INCLUDE (room_id, status, review_required);
CREATE INDEX IF NOT EXISTS quality_records_year_grain_room_read_idx
ON aureka_quality.quality_records (profile_year, measurement_grain, room_id)
INCLUDE (id, status, record_date, period_start, created_at, updated_at)
WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS quality_records_warning_scope_idx
ON aureka_quality.quality_records (profile_year, room_id)
WHERE status <> 'archived'
  AND jsonb_typeof(core_data->'source_import'->'source_warnings') = 'array'
  AND core_data->'source_import'->'source_warnings' <> '[]'::jsonb;
ANALYZE aureka_quality.quality_records;
ANALYZE aureka_quality.quality_record_responses;
