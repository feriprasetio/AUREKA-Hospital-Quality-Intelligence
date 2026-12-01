-- Applied to production as 20261201050621. Owner configured separately via app_settings.
-- No user UUID, hash, clinical data, or credentials in repository. Fail closed without owner config.
create or replace function public.aureka_pmkp_mass_validation(p_operation text, p_year integer default null, p_limit integer default null, p_reason text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare allowed boolean;
begin
  allowed := auth.uid() is not null
    and coalesce(aureka_system.is_superadmin(),false)
    and coalesce(aureka_system.password_rotation_complete(),false)
    and exists (
      select 1 from aureka_system.app_settings s
      where s.key='pmkp_mass_validation_owner_sha256'
      and s.value_json = to_jsonb(encode(sha256(convert_to(auth.uid()::text,'UTF8')),'hex'))
    );
  if p_operation='access' then return to_jsonb(coalesce(allowed,false)); end if;
  if not coalesce(allowed,false) then raise exception 'Akses tombol validasi khusus PMKP ditolak.' using errcode='42501'; end if;
  if p_operation='preview' then
    return jsonb_build_object('validation',public.aureka_superadmin_validation_preview(p_year,null),'exact',public.aureka_superadmin_exact_reconciliation_preview(p_year,null));
  elsif p_operation='reconcile' then
    return public.aureka_superadmin_exact_reconciliation_batch(p_year,null,p_limit,p_reason);
  elsif p_operation='validate' then
    return public.aureka_superadmin_validate_ready_batch(p_year,null,p_limit,p_reason);
  end if;
  raise exception 'Operasi validasi tidak dikenal.' using errcode='22023';
end;
$function$;
revoke all on function public.aureka_pmkp_mass_validation(text,integer,integer,text) from public, anon, authenticated, service_role;
grant execute on function public.aureka_pmkp_mass_validation(text,integer,integer,text) to authenticated;
