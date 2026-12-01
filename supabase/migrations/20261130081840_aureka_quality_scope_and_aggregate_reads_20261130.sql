SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE FUNCTION aureka_system.quality_read_room_ids()
RETURNS bigint[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
 SELECT coalesce(pg_catalog.array_agg(r.id), '{}'::bigint[])
 FROM public.master_rooms r
 WHERE aureka_system.has_quality_room_access(r.id);
$function$;
REVOKE ALL ON FUNCTION aureka_system.quality_read_room_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION aureka_system.quality_read_room_ids() TO authenticated;

-- Compare the existing access predicate with the cached room set for every profile
-- and every room. No clinical rows or account identifiers are returned.
DO $check$
DECLARE p record; mismatch bigint; old_sub text := current_setting('request.jwt.claim.sub',true); old_claims text := current_setting('request.jwt.claims',true);
BEGIN
 FOR p IN SELECT user_id FROM aureka_system.user_profiles LOOP
   PERFORM set_config('request.jwt.claim.sub',p.user_id::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p.user_id::text,'role','authenticated')::text,true);
   SELECT count(*) INTO mismatch FROM public.master_rooms r
   WHERE aureka_system.has_quality_room_access(r.id) IS DISTINCT FROM (r.id = ANY(aureka_system.quality_read_room_ids()));
   IF mismatch <> 0 THEN RAISE EXCEPTION 'Quality read scope parity failed'; END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
 PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
END
$check$;
ALTER POLICY qi_records_select ON aureka_quality.quality_records
USING (room_id = ANY ((SELECT aureka_system.quality_read_room_ids())::bigint[]));
ALTER POLICY qi_profiles_select ON aureka_quality.indicator_profiles
USING (room_id = ANY ((SELECT aureka_system.quality_read_room_ids())::bigint[]));
ALTER POLICY qi_responses_select ON aureka_quality.quality_record_responses
USING (EXISTS (SELECT 1 FROM aureka_quality.quality_records r WHERE r.id = quality_record_responses.record_id AND r.room_id = ANY ((SELECT aureka_system.quality_read_room_ids())::bigint[])));
ALTER POLICY require_password_rotation_complete ON aureka_quality.quality_record_responses
USING ((SELECT aureka_system.password_rotation_complete()))
WITH CHECK ((SELECT aureka_system.password_rotation_complete()));
ALTER POLICY require_password_rotation_complete ON aureka_quality.indicator_profiles
USING ((SELECT aureka_system.password_rotation_complete()))
WITH CHECK ((SELECT aureka_system.password_rotation_complete()));

CREATE OR REPLACE FUNCTION public.aureka_gov_infographics_summary(p_year integer DEFAULT NULL::integer, p_room bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text;
  v_user_room bigint;
  v_room_id bigint;
  v_room_name text;
  v_year integer := coalesce(p_year, extract(year from pg_catalog.now())::integer);
  v_quality_active bigint := 0;
  v_quality_records bigint := 0;
  v_quality_validated bigint := 0;
  v_quality_monthly jsonb := '[]'::jsonb;
  v_quality_categories jsonb := '[]'::jsonb;
  v_clinical_total bigint := 0;
  v_clinical_validated bigint := 0;
  v_clinical_monthly jsonb := '[]'::jsonb;
  v_clinical_categories jsonb := '[]'::jsonb;
  v_pathway_audits bigint := 0;
  v_pathway_validated bigint := 0;
  v_death_audits bigint := 0;
  v_death_validated bigint := 0;
  v_incident_total bigint := 0;
  v_incident_open bigint := 0;
  v_incident_closed bigint := 0;
  v_incident_monthly jsonb := '[]'::jsonb;
  v_risk_total bigint := 0;
  v_risk_very_high bigint := 0;
  v_risk_open bigint := 0;
  v_risk_relationships bigint := 0;
  v_risk_monthly jsonb := '[]'::jsonb;
  v_risk_levels jsonb := '[]'::jsonb;
  v_risk_categories jsonb := '[]'::jsonb;
  v_recommendations bigint := 0;
  v_actions bigint := 0;
  v_open_actions bigint := 0;
  v_overdue_actions bigint := 0;
  v_completed_actions bigint := 0;
begin
  if auth.uid() is null then
    raise exception 'Autentikasi diperlukan.' using errcode = '28000';
  end if;
  if v_year < 2000 or v_year > 2100 then
    raise exception 'Periode infografis tidak valid.' using errcode = '22023';
  end if;

  select m.role_code, m.room_id into v_role, v_user_room
  from aureka_governance.me() m
  limit 1;

  if v_role is null then
    raise exception 'Profil dan role pengguna tidak ditemukan.' using errcode = '42501';
  end if;

  if v_role in ('ADMIN', 'PMKP', 'MANAGEMENT', 'DIREKTUR', 'DEWAN_PENGAWAS') then
    v_room_id := p_room;
  elsif v_role in ('KABID', 'PIC', 'VALIDATOR') then
    if v_user_room is null then
      raise exception 'Akun belum dipetakan ke unit kerja.' using errcode = '42501';
    end if;
    if p_room is not null and p_room <> v_user_room then
      raise exception 'Akses infografis dibatasi pada unit penugasan.' using errcode = '42501';
    end if;
    v_room_id := v_user_room;
  else
    raise exception 'Role tidak memiliki akses infografis.' using errcode = '42501';
  end if;

  if v_room_id is not null then
    select mr.name into v_room_name from public.master_rooms mr
    where mr.id = v_room_id and mr.is_active = true;
    if v_room_name is null then
      raise exception 'Unit yang dipilih tidak ditemukan atau tidak aktif.' using errcode = '22023';
    end if;
  else
    v_room_name := 'Seluruh rumah sakit';
  end if;

  select count(*) into v_quality_active
  from aureka_quality.indicator_profiles ip
  where ip.profile_year = v_year and ip.is_active = true
    and (v_room_id is null or ip.room_id = v_room_id);

  select count(*), count(*) filter (where qr.status = 'validated')
    into v_quality_records, v_quality_validated
  from aureka_quality.quality_records qr
  where qr.profile_year = v_year and qr.archived_at is null
    and qr.measurement_grain is distinct from 'patient_episode'
    and (v_room_id is null or qr.room_id = v_room_id);

  select coalesce(jsonb_agg(jsonb_build_object(
      'month', months.month, 'total', coalesce(monthly.total, 0), 'validated', coalesce(monthly.validated, 0)
    ) order by months.month), '[]'::jsonb)
  into v_quality_monthly
  from generate_series(1, 12) as months(month)
  left join (
    select extract(month from coalesce(qr.period_start, qr.record_date, qr.created_at::date))::integer as month,
      count(*) as total, count(*) filter (where qr.status = 'validated') as validated
    from aureka_quality.quality_records qr
    where qr.profile_year = v_year and qr.archived_at is null
      and qr.measurement_grain is distinct from 'patient_episode'
      and (v_room_id is null or qr.room_id = v_room_id)
    group by 1
  ) monthly on monthly.month = months.month;

  select coalesce(jsonb_agg(jsonb_build_object('label', category_rows.label, 'count', category_rows.count) order by category_rows.count desc), '[]'::jsonb)
    into v_quality_categories
  from (
    select ip.category as label, count(*) as count
    from aureka_quality.indicator_profiles ip
    where ip.profile_year = v_year and ip.is_active = true
      and ip.category is not null and btrim(ip.category) <> ''
      and (v_room_id is null or ip.room_id = v_room_id)
    group by ip.category order by count(*) desc limit 8
  ) category_rows;

  -- Aggregate patient-episode quality records separately from operational indicator logbooks.
  -- No patient identifiers, subject keys, or clinical JSON are returned by this function.
  select count(*), count(*) filter (where qr.status = 'validated')
    into v_clinical_total, v_clinical_validated
  from aureka_quality.quality_records qr
  where qr.profile_year = v_year and qr.archived_at is null
    and qr.measurement_grain = 'patient_episode'
    and (v_room_id is null or qr.room_id = v_room_id);

  select coalesce(jsonb_agg(jsonb_build_object(
      'month', months.month, 'total', coalesce(monthly.total, 0), 'validated', coalesce(monthly.validated, 0)
    ) order by months.month), '[]'::jsonb)
  into v_clinical_monthly
  from generate_series(1, 12) as months(month)
  left join (
    select extract(month from coalesce(qr.period_start, qr.record_date, qr.created_at::date))::integer as month,
      count(*) as total, count(*) filter (where qr.status = 'validated') as validated
    from aureka_quality.quality_records qr
    where qr.profile_year = v_year and qr.archived_at is null
      and qr.measurement_grain = 'patient_episode'
      and (v_room_id is null or qr.room_id = v_room_id)
    group by 1
  ) monthly on monthly.month = months.month;

  select coalesce(jsonb_agg(jsonb_build_object('label', clinical_categories.label, 'count', clinical_categories.count) order by clinical_categories.count desc), '[]'::jsonb)
    into v_clinical_categories
  from (
    select distinct_pairs.label, count(*) as count
    from (
      select distinct coalesce(ip.category, 'Belum dikategorikan') as label, qr.id
      from aureka_quality.quality_records qr
      join aureka_quality.quality_record_responses qrr on qrr.record_id = qr.id
      join aureka_quality.indicator_profiles ip on ip.id = qrr.indicator_id
      where qr.profile_year = v_year and qr.archived_at is null
        and qr.measurement_grain = 'patient_episode'
        and (v_room_id is null or qr.room_id = v_room_id)
    ) distinct_pairs
    group by distinct_pairs.label order by count(*) desc limit 8
  ) clinical_categories;

  select count(*), count(*) filter (where cpa.status = 'validated')
    into v_pathway_audits, v_pathway_validated
  from aureka_quality.clinical_pathway_audits cpa
  where cpa.admission_date >= pg_catalog.make_date(v_year, 1, 1)
    and cpa.admission_date < pg_catalog.make_date(v_year + 1, 1, 1)
    and (v_room_id is null or cpa.room_id = v_room_id);

  select count(*), count(*) filter (where cda.status = 'validated')
    into v_death_audits, v_death_validated
  from aureka_quality.clinical_death_audits cda
  where cda.created_at >= pg_catalog.make_date(v_year, 1, 1)::timestamptz
    and cda.created_at < pg_catalog.make_date(v_year + 1, 1, 1)::timestamptz
    and (v_room_id is null or cda.room_id = v_room_id);

  if v_role in ('ADMIN', 'PMKP', 'MANAGEMENT', 'KABID', 'DIREKTUR', 'DEWAN_PENGAWAS', 'PIC') then
    select count(*),
      count(*) filter (where lower(i.status) in ('submitted', 'under_review', 'investigation')),
      count(*) filter (where lower(i.status) in ('closed', 'resolved', 'selesai', 'ditutup'))
    into v_incident_total, v_incident_open, v_incident_closed
    from aureka_patient_safety.incidents i
    where i.incident_date >= pg_catalog.make_date(v_year, 1, 1)
      and i.incident_date < pg_catalog.make_date(v_year + 1, 1, 1)
      and (v_room_id is null or i.unit_name = v_room_name)
      and (v_role <> 'PIC' or i.created_by = auth.uid());

    select coalesce(jsonb_agg(jsonb_build_object('month', months.month, 'total', coalesce(monthly.total, 0)) order by months.month), '[]'::jsonb)
    into v_incident_monthly
    from generate_series(1, 12) as months(month)
    left join (
      select extract(month from i.incident_date)::integer as month, count(*) as total
      from aureka_patient_safety.incidents i
      where i.incident_date >= pg_catalog.make_date(v_year, 1, 1)
        and i.incident_date < pg_catalog.make_date(v_year + 1, 1, 1)
        and (v_room_id is null or i.unit_name = v_room_name)
        and (v_role <> 'PIC' or i.created_by = auth.uid())
      group by 1
    ) monthly on monthly.month = months.month;
  end if;

  select count(*), count(*) filter (where r.risk_level = 'Sangat Tinggi'), count(*) filter (where r.status = 'Open')
    into v_risk_total, v_risk_very_high, v_risk_open
  from aureka_risk.risk_register r
  where (v_room_id is null or r.unit_id = v_room_id);

  select count(*) into v_risk_relationships
  from aureka_risk.risk_relationships rr
  where exists (select 1 from aureka_risk.risk_register sr where sr.id = rr.source_risk_id and (v_room_id is null or sr.unit_id = v_room_id))
    and exists (select 1 from aureka_risk.risk_register tr where tr.id = rr.target_risk_id and (v_room_id is null or tr.unit_id = v_room_id));

  select coalesce(jsonb_agg(jsonb_build_object('label', levels.label, 'count', levels.count) order by levels.count desc), '[]'::jsonb)
  into v_risk_levels
  from (select coalesce(r.risk_level, 'Belum dinilai') as label, count(*) as count
    from aureka_risk.risk_register r where (v_room_id is null or r.unit_id = v_room_id) group by 1) levels;

  select coalesce(jsonb_agg(jsonb_build_object('label', categories.label, 'count', categories.count) order by categories.count desc), '[]'::jsonb)
  into v_risk_categories
  from (select coalesce(r.category, 'Belum dikategorikan') as label, count(*) as count
    from aureka_risk.risk_register r where (v_room_id is null or r.unit_id = v_room_id)
    group by 1 order by count(*) desc limit 8) categories;

  select coalesce(jsonb_agg(jsonb_build_object('month', months.month, 'total', coalesce(monthly.total, 0)) order by months.month), '[]'::jsonb)
  into v_risk_monthly
  from generate_series(1, 12) as months(month)
  left join (
    select extract(month from r.created_at)::integer as month, count(*) as total
    from aureka_risk.risk_register r
    where r.created_at >= pg_catalog.make_date(v_year, 1, 1)::timestamptz
      and r.created_at < pg_catalog.make_date(v_year + 1, 1, 1)::timestamptz
      and (v_room_id is null or r.unit_id = v_room_id)
    group by 1
  ) monthly on monthly.month = months.month;

  select count(*) into v_recommendations
  from aureka_governance.recommendations r
  where r.program_year = v_year and r.status = 'aktif'
    and (v_role in ('ADMIN', 'PMKP', 'MANAGEMENT', 'DIREKTUR') or exists (
      select 1 from aureka_governance.actions a where a.recommendation_id = r.id
        and (a.responsible_level = v_role or (v_role in ('PIC', 'VALIDATOR') and a.responsible_level = 'UNIT' and a.assigned_room_id = v_user_room))
    ));

  select count(*),
    count(*) filter (where a.status not in ('terverifikasi', 'dibatalkan')),
    count(*) filter (where a.due_date < current_date and a.status not in ('terverifikasi', 'dibatalkan')),
    count(*) filter (where a.status in ('terverifikasi', 'selesai'))
  into v_actions, v_open_actions, v_overdue_actions, v_completed_actions
  from aureka_governance.actions a
  left join aureka_governance.recommendations r on r.id = a.recommendation_id
  where coalesce(r.program_year, extract(year from a.created_at)::integer) = v_year
    and (v_role in ('ADMIN', 'PMKP', 'MANAGEMENT', 'DIREKTUR') or a.responsible_level = v_role
      or (v_role in ('PIC', 'VALIDATOR') and a.responsible_level = 'UNIT' and a.assigned_room_id = v_user_room));



  return jsonb_build_object(
    'year', v_year, 'room_id', v_room_id, 'room_name', v_room_name,
    'quality', jsonb_build_object('active_indicators', v_quality_active, 'records', v_quality_records,
      'validated', v_quality_validated, 'validation_rate', case when v_quality_records > 0 then round(v_quality_validated::numeric * 100 / v_quality_records, 1) else 0 end,
      'monthly', v_quality_monthly, 'categories', v_quality_categories),
    'clinical', jsonb_build_object('episodes', v_clinical_total, 'validated_episodes', v_clinical_validated, 'validation_rate', case when v_clinical_total > 0 then round(v_clinical_validated::numeric * 100 / v_clinical_total, 1) else 0 end, 'monthly', v_clinical_monthly, 'categories', v_clinical_categories, 'clinical_pathway_audits', v_pathway_audits, 'clinical_pathway_validated', v_pathway_validated, 'clinical_death_audits', v_death_audits, 'clinical_death_validated', v_death_validated),
    'incidents', jsonb_build_object('total', v_incident_total, 'open', v_incident_open, 'closed', v_incident_closed, 'monthly', v_incident_monthly),
    'risk', jsonb_build_object('total', v_risk_total, 'very_high', v_risk_very_high, 'open', v_risk_open, 'relationships', v_risk_relationships,
      'monthly', v_risk_monthly, 'levels', v_risk_levels, 'categories', v_risk_categories),
    'program', jsonb_build_object('recommendations', v_recommendations, 'actions', v_actions, 'open_actions', v_open_actions,
      'overdue_actions', v_overdue_actions, 'completed_actions', v_completed_actions),
    'regulation', jsonb_build_object('published', 0, 'pending_approval', 0, 'review_due', 0)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.aureka_quality_room_month_counts(p_year integer, p_grain text DEFAULT NULL::text)
 RETURNS TABLE(room_id bigint, month integer, measurement_grain text, total bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'aureka_quality', 'aureka_system', 'public'
AS $function$
  with allowed as materialized (
    select r.id
    from public.master_rooms r
    where auth.uid() is not null
      and aureka_system.has_quality_room_access(r.id)
  )
  select q.room_id::bigint,
         extract(month from coalesce(q.record_date, q.period_start))::integer as month,
         q.measurement_grain::text,
         count(*)::bigint
  from aureka_quality.quality_records q
  join allowed a on a.id = q.room_id
  where q.profile_year = p_year
    and q.archived_at is null
    and q.status <> 'archived'
    and (p_grain is null or q.measurement_grain = p_grain)
  group by 1, 2, 3;
$function$;

CREATE OR REPLACE FUNCTION public.aureka_quality_room_reporting_status(p_year integer)
 RETURNS TABLE(room_id bigint, month integer, total bigint, latest_report_at timestamp with time zone, latest_period date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'aureka_quality', 'aureka_system', 'public'
AS $function$
  with allowed as materialized (
    select r.id
    from public.master_rooms r
    where auth.uid() is not null
      and aureka_system.has_quality_room_access(r.id)
  )
  select q.room_id::bigint,
         extract(month from coalesce(q.record_date, q.period_start))::integer,
         count(*)::bigint,
         max(coalesce(q.updated_at, q.created_at)),
         max(coalesce(q.record_date, q.period_start))
  from aureka_quality.quality_records q
  join allowed a on a.id = q.room_id
  where q.profile_year = p_year
    and q.archived_at is null
    and q.status <> 'archived'
    and coalesce(q.record_date, q.period_start) >= make_date(p_year, 1, 1)
    and coalesce(q.record_date, q.period_start) < make_date(p_year + 1, 1, 1)
  group by q.room_id, extract(month from coalesce(q.record_date, q.period_start))
  order by q.room_id, extract(month from coalesce(q.record_date, q.period_start));
$function$;

CREATE OR REPLACE FUNCTION aureka_quality.quality_reconciliation_list(p_profile_year integer DEFAULT 2026, p_room_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '45s'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_role text := aureka_system.current_role_code();
  v_rooms bigint[];
  v_response_groups jsonb := '[]'::jsonb;
  v_warning_groups jsonb := '[]'::jsonb;
  v_recent_audit jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Login diperlukan untuk membuka Pusat Rekonsiliasi Data.' USING ERRCODE = '28000';
  END IF;
  IF COALESCE(v_role,'') NOT IN ('ADMIN','PMKP') THEN
    RAISE EXCEPTION 'Pusat Rekonsiliasi Data hanya dapat dikelola Admin atau Komite PMKP.' USING ERRCODE = '42501';
  END IF;
  IF p_profile_year IS NULL OR p_profile_year < 2000 OR p_profile_year > 2100 THEN
    RAISE EXCEPTION 'Tahun profil tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF p_room_id IS NOT NULL AND NOT aureka_system.has_quality_room_access(p_room_id) THEN
    RAISE EXCEPTION 'Akses rekonsiliasi ke unit yang dipilih tidak diberikan.' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(pg_catalog.array_agg(r.id ORDER BY r.sort_order), '{}'::bigint[])
    INTO v_rooms
  FROM public.master_rooms r
  WHERE r.is_active = true
    AND aureka_system.has_quality_room_access(r.id)
    AND (p_room_id IS NULL OR r.id = p_room_id);

  IF pg_catalog.cardinality(v_rooms) = 0 THEN
    RAISE EXCEPTION 'Tidak ada unit yang dapat diakses untuk rekonsiliasi.' USING ERRCODE = '42501';
  END IF;

  WITH pending AS (
    SELECT
      qr.room_id,
      qr.profile_year,
      rr.indicator_id,
      ip.code AS indicator_code,
      ip.title AS indicator_title,
      ip.options_json,
      COALESCE(NULLIF(pg_catalog.btrim(rr.raw_value->>'source_value'), ''), rr.response_label, '') AS source_label,
      NULLIF(pg_catalog.btrim(rr.raw_value->>'source_code'), '') AS source_code,
      COALESCE(NULLIF(rr.raw_value->>'mapping_status',''), 'unknown') AS mapping_status,
      rr.id AS response_id
    FROM aureka_quality.quality_record_responses rr
    JOIN aureka_quality.quality_records qr ON qr.id = rr.record_id
    JOIN aureka_quality.indicator_profiles ip ON ip.id = rr.indicator_id
    WHERE qr.room_id = ANY(v_rooms)
      AND qr.profile_year = p_profile_year
      AND qr.status <> 'archived'
      AND rr.review_status = 'pending'
  ),
  grouped AS (
    SELECT
      room_id, profile_year, indicator_id, indicator_code, indicator_title,
      options_json, source_label, source_code, mapping_status,
      pg_catalog.count(*)::integer AS affected_count
    FROM pending
    GROUP BY room_id, profile_year, indicator_id, indicator_code, indicator_title,
      options_json, source_label, source_code, mapping_status
  ),
  with_suggestions AS (
    SELECT
      g.*,
      r.name AS room_name,
      candidate.match_count,
      candidate.target_label,
      candidate.target_code,
      (
        candidate.match_count = 1
        AND candidate.target_code BETWEEN 1 AND 3
        AND (g.source_code IS NULL OR g.source_code = candidate.target_code::text)
        AND g.mapping_status NOT IN ('source_master_conflict','source_code_conflict','ambiguous_master','not_in_master')
      ) AS auto_fixable
    FROM grouped g
    JOIN public.master_rooms r ON r.id = g.room_id
    LEFT JOIN LATERAL (
      SELECT
        pg_catalog.count(*)::integer AS match_count,
        pg_catalog.min(opt.value->>'label') AS target_label,
        pg_catalog.min((opt.value->>'code')::smallint) AS target_code
      FROM pg_catalog.jsonb_array_elements(
        CASE WHEN pg_catalog.jsonb_typeof(g.options_json) = 'array' THEN g.options_json ELSE '[]'::jsonb END
      ) AS opt(value)
      WHERE aureka_quality.quality_reconciliation_normalize_label(g.source_label)
          = aureka_quality.quality_reconciliation_normalize_label(opt.value->>'label')
        AND (opt.value->>'code') ~ '^[1-3]$'
    ) candidate ON true
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'room_id', room_id,
        'room_name', room_name,
        'profile_year', profile_year,
        'indicator_id', indicator_id,
        'indicator_code', indicator_code,
        'indicator_title', indicator_title,
        'source_label', source_label,
        'source_code', source_code,
        'mapping_status', mapping_status,
        'affected_count', affected_count,
        'auto_fixable', COALESCE(auto_fixable, false),
        'suggested_target_label', CASE WHEN auto_fixable THEN target_label ELSE NULL END,
        'suggested_target_code', CASE WHEN auto_fixable THEN target_code ELSE NULL END,
        'options', CASE WHEN pg_catalog.jsonb_typeof(options_json) = 'array' THEN options_json ELSE '[]'::jsonb END
      )
      ORDER BY room_name, indicator_code, source_label
    ),
    '[]'::jsonb
  )
  INTO v_response_groups
  FROM with_suggestions;

  WITH warning_items AS (
    SELECT DISTINCT
      qr.id AS record_id,
      qr.room_id,
      qr.profile_year,
      pg_catalog.btrim(w.warning_text) AS warning_text,
      pg_catalog.md5(pg_catalog.btrim(w.warning_text)) AS warning_hash,
      wr.review_state
    FROM aureka_quality.quality_records qr
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements_text(
      CASE
        WHEN pg_catalog.jsonb_typeof(qr.core_data->'source_import'->'source_warnings') = 'array'
        THEN qr.core_data->'source_import'->'source_warnings'
        ELSE '[]'::jsonb
      END
    ) AS w(warning_text)
    LEFT JOIN aureka_quality.quality_reconciliation_warning_reviews wr
      ON wr.record_id = qr.id
     AND wr.warning_hash = pg_catalog.md5(pg_catalog.btrim(w.warning_text))
    WHERE qr.room_id = ANY(v_rooms)
      AND qr.profile_year = p_profile_year
      AND qr.status <> 'archived'
      AND pg_catalog.jsonb_typeof(qr.core_data->'source_import'->'source_warnings') = 'array'
      AND qr.core_data->'source_import'->'source_warnings' <> '[]'::jsonb
      AND pg_catalog.btrim(w.warning_text) <> ''
      AND wr.review_state IS DISTINCT FROM 'resolved'
  ),
  grouped_warnings AS (
    SELECT
      wi.room_id,
      r.name AS room_name,
      wi.profile_year,
      wi.warning_hash,
      wi.warning_text,
      pg_catalog.count(DISTINCT wi.record_id)::integer AS affected_count,
      pg_catalog.count(DISTINCT wi.record_id) FILTER (WHERE wi.review_state IS NULL)::integer AS pending_count,
      pg_catalog.count(DISTINCT wi.record_id) FILTER (WHERE wi.review_state = 'needs_source_correction')::integer AS needs_source_correction_count,
      (
        wi.warning_text ~* '(cache formula|formula.*error|los.*berbeda|nilai.*los.*sumber)'
        AND wi.warning_text ~* '(dihitung ulang|nilai turunan|memakai tanggal)'
      ) AS safe_derived_value
    FROM warning_items wi
    JOIN public.master_rooms r ON r.id = wi.room_id
    GROUP BY wi.room_id, r.name, wi.profile_year, wi.warning_hash, wi.warning_text
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'room_id', room_id,
        'room_name', room_name,
        'profile_year', profile_year,
        'warning_hash', warning_hash,
        'warning_text', warning_text,
        'affected_count', affected_count,
        'pending_count', pending_count,
        'needs_source_correction_count', needs_source_correction_count,
        'safe_derived_value', safe_derived_value
      )
      ORDER BY room_name, warning_text
    ),
    '[]'::jsonb
  )
  INTO v_warning_groups
  FROM grouped_warnings;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', a.id,
        'room_id', a.room_id,
        'profile_year', a.profile_year,
        'action_type', a.action_type,
        'source_label', a.source_label,
        'source_code', a.source_code,
        'target_label', a.target_label,
        'target_code', a.target_code,
        'decision_note', a.decision_note,
        'affected_record', a.record_id,
        'created_at', a.created_at
      )
      ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_audit
  FROM (
    SELECT *
    FROM aureka_quality.quality_reconciliation_audit
    WHERE room_id = ANY(v_rooms)
      AND profile_year = p_profile_year
    ORDER BY created_at DESC
    LIMIT 30
  ) a;

  RETURN pg_catalog.jsonb_build_object(
    'profile_year', p_profile_year,
    'room_scope', p_room_id,
    'response_groups', v_response_groups,
    'warning_groups', v_warning_groups,
    'recent_audit', v_recent_audit,
    'summary', pg_catalog.jsonb_build_object(
      'response_group_count', pg_catalog.jsonb_array_length(v_response_groups),
      'response_record_count', COALESCE((
        SELECT pg_catalog.sum((item->>'affected_count')::integer)
        FROM pg_catalog.jsonb_array_elements(v_response_groups) AS item
      ), 0),
      'auto_fixable_group_count', COALESCE((
        SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_array_elements(v_response_groups) AS item
        WHERE (item->>'auto_fixable')::boolean = true
      ), 0),
      'auto_fixable_record_count', COALESCE((
        SELECT pg_catalog.sum((item->>'affected_count')::integer)
        FROM pg_catalog.jsonb_array_elements(v_response_groups) AS item
        WHERE (item->>'auto_fixable')::boolean = true
      ), 0),
      'warning_group_count', pg_catalog.jsonb_array_length(v_warning_groups),
      'warning_record_count', COALESCE((
        SELECT pg_catalog.sum((item->>'affected_count')::integer)
        FROM pg_catalog.jsonb_array_elements(v_warning_groups) AS item
      ), 0)
    )
  );
END;
$function$;
