SET LOCAL lock_timeout='2s';
ALTER FUNCTION public.aureka_patient_record_analytics(bigint,integer) RESET work_mem;