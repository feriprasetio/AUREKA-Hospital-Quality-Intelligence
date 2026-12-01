-- Keep ordinary settings readable while protecting the owner marker.
-- The owner still reads its row through the existing SECURITY INVOKER RPC.
create policy restrict_pmkp_validation_owner_setting
  on aureka_system.app_settings
  as restrictive
  for select
  to authenticated
  using (
    key is distinct from 'pmkp_mass_validation_owner_sha256'
    or value_json = (
      select to_jsonb(encode(sha256(convert_to(auth.uid()::text, 'UTF8')), 'hex'))
    )
  );
