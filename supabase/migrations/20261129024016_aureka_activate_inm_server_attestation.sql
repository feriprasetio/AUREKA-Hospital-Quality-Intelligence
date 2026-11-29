
-- Frontend using the authenticated server calculator is deployed.
-- Keep history and withdrawals untouched; protect new INM submissions and approvals.
drop trigger if exists aureka_require_inm_server_attestation on aureka_system.public_portal_snapshots;
create trigger aureka_require_inm_server_attestation
before insert or update of status on aureka_system.public_portal_snapshots
for each row execute function aureka_system.require_inm_server_attestation();
comment on function aureka_system.require_inm_server_attestation() is 'Active single-use actor, period, exact payload and live source fingerprint guard for new INM submissions and approvals. Existing published history remains unchanged.';
do $test$
begin
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='aureka_system.public_portal_snapshots'::regclass and tgname='aureka_require_inm_server_attestation' and tgenabled='O') then
   raise exception 'INM attestation enforcement trigger is missing';
 end if;
 if has_function_privilege('authenticated','public.aureka_register_inm_server_attestation(uuid,text,jsonb,text)','EXECUTE')
 or has_function_privilege('anon','public.aureka_register_inm_server_attestation(uuid,text,jsonb,text)','EXECUTE') then
   raise exception 'INM attestation writer unexpectedly exposed';
 end if;
end;
$test$;

