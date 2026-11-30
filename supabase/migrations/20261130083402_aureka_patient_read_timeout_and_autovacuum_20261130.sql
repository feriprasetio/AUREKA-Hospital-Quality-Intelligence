SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
-- The heavy annual analytics query is already optimized; this bounded RPC-only
-- exemption prevents the default 8s role timeout from rejecting valid reads.
ALTER FUNCTION public.aureka_patient_record_analytics(bigint,integer)
SET statement_timeout TO '20s';
-- Lower maintenance thresholds only for the two tables with elevated dead tuples.
ALTER TABLE aureka_quality.quality_records SET
(autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE aureka_quality.patient_index SET
(autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.02);
NOTIFY pgrst, 'reload schema';
