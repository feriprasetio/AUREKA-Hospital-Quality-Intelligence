
CREATE OR REPLACE FUNCTION aureka_quality.import_staff_directory_atomic(p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n integer; affected integer;
BEGIN
 IF auth.uid() IS NULL OR aureka_system.current_role_code() IS DISTINCT FROM 'ADMIN' THEN
  RAISE EXCEPTION 'Hanya Super Admin dapat mengimpor direktori.' USING ERRCODE='42501';
 END IF;
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' THEN RAISE EXCEPTION 'Format impor tidak valid.' USING ERRCODE='22023'; END IF;
 n:=jsonb_array_length(p_rows);
 IF n<1 OR n>5000 OR octet_length(p_rows::text)>12000000 THEN RAISE EXCEPTION 'Impor harus berisi 1–5000 rekam dalam batas ukuran.' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(6592026);
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) AS x(id uuid,employee_code text,display_name text,normalized_name text,profession_group text,source_year integer,directory_status text)
 WHERE id IS NULL OR nullif(btrim(employee_code),'') IS NULL OR nullif(btrim(display_name),'') IS NULL OR nullif(btrim(normalized_name),'') IS NULL OR nullif(btrim(profession_group),'') IS NULL OR directory_status IS NULL OR directory_status NOT IN ('available','needs_review','inactive') OR source_year NOT BETWEEN 1900 AND 2200)
 THEN RAISE EXCEPTION 'Identitas, status, atau tahun sumber tidak valid.' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT id) FROM jsonb_to_recordset(p_rows) AS x(id uuid))<>n OR (SELECT count(DISTINCT btrim(employee_code)) FROM jsonb_to_recordset(p_rows) AS x(employee_code text))<>n THEN RAISE EXCEPTION 'ID atau kode ganda dalam CSV.' USING ERRCODE='23505'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) AS x(id uuid,employee_code text) JOIN aureka_quality.staff_directory d ON d.id=x.id WHERE d.employee_code<>btrim(x.employee_code)) THEN RAISE EXCEPTION 'ID sudah dimiliki kode AUREKA lain. Periksa identitas sumber.' USING ERRCODE='23505'; END IF;
 INSERT INTO aureka_quality.staff_directory(id,employee_code,display_name,normalized_name,name_prefix,credentials,profession_group,position_title,source_unit,staff_group,source_sheet,source_year,directory_status,review_note,created_by,updated_by)
 SELECT x.id,btrim(x.employee_code),btrim(x.display_name),lower(btrim(x.normalized_name)),coalesce(x.name_prefix,''),coalesce(x.credentials,''),btrim(x.profession_group),coalesce(x.position_title,''),coalesce(x.source_unit,''),coalesce(x.staff_group,''),coalesce(x.source_sheet,''),x.source_year,x.directory_status,coalesce(x.review_note,''),auth.uid(),auth.uid()
 FROM jsonb_to_recordset(p_rows) AS x(id uuid,employee_code text,display_name text,normalized_name text,name_prefix text,credentials text,profession_group text,position_title text,source_unit text,staff_group text,source_sheet text,source_year integer,directory_status text,review_note text)
 ON CONFLICT(employee_code) DO UPDATE SET display_name=excluded.display_name,normalized_name=excluded.normalized_name,name_prefix=excluded.name_prefix,credentials=excluded.credentials,profession_group=excluded.profession_group,position_title=excluded.position_title,source_unit=excluded.source_unit,staff_group=excluded.staff_group,source_sheet=excluded.source_sheet,source_year=excluded.source_year,directory_status=excluded.directory_status,review_note=excluded.review_note,updated_by=auth.uid();
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>n THEN RAISE EXCEPTION 'Jumlah impor tidak sesuai; seluruh perubahan dibatalkan.'; END IF;
 RETURN jsonb_build_object('processed',affected);
END $$;
REVOKE ALL ON FUNCTION aureka_quality.import_staff_directory_atomic(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION aureka_quality.import_staff_directory_atomic(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION aureka_quality.guard_staff_identity_keys()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.employee_code IS DISTINCT FROM OLD.employee_code THEN
 RAISE EXCEPTION 'ID dan kode AUREKA permanen; gunakan rekonsiliasi identitas resmi.' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS staff_identity_keys_immutable ON aureka_quality.staff_directory;
CREATE TRIGGER staff_identity_keys_immutable BEFORE UPDATE OF id,employee_code ON aureka_quality.staff_directory FOR EACH ROW EXECUTE FUNCTION aureka_quality.guard_staff_identity_keys();


