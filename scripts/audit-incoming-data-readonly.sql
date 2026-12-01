-- Read-only technical audit; run with an authorized operator in an isolated session.
-- No patient identifiers, record payloads or writes. Do not publish results publicly.
begin read only;
select profile_year,readiness,count(*) from aureka_quality.bulk_validation_readiness group by 1,2 order by 1,2;
select profile_year,count(*) eligible_responses,count(distinct record_id) eligible_records from aureka_quality.superadmin_exact_response_candidates group by 1;
select r.measurement_grain record_grain,p.measurement_grain profile_grain,r.room_id,count(*) responses,count(distinct r.id) records
from aureka_quality.quality_record_responses rr join aureka_quality.quality_records r on r.id=rr.record_id join aureka_quality.indicator_profiles p on p.id=rr.indicator_id
where r.measurement_grain<>p.measurement_grain group by 1,2,3;
select count(*) duplicate_subject_scope_groups from (select room_id,profile_year,measurement_grain,subject_key,record_date from aureka_quality.quality_records where archived_at is null and nullif(btrim(subject_key),'') is not null group by 1,2,3,4,5 having count(*)>1) d;
select count(*) missing_incident_unit from aureka_patient_safety.incidents where room_id is null;
select status,count(*) from aureka_quality.realcost_imports group by 1;
rollback;
