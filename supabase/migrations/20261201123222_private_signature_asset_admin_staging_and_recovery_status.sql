CREATE OR REPLACE FUNCTION public.aureka_replace_quarantined_signature_asset(p_asset_code text, p_mime text, p_image_base64 text, p_file_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text := aureka_system.current_role_code();
  v_name text;
  v_asset aureka_system.legal_signature_assets%rowtype;
  v_bytes bytea;
  v_hash text;
  v_new_id uuid;
  v_new_code text;
BEGIN
  IF auth.uid() IS NULL OR v_role IS NULL OR v_role NOT IN ('ADMIN','PMKP','DIREKTUR') THEN
    RAISE EXCEPTION 'Hanya Super Admin atau pemilik aset yang aktif dapat menyediakan pengganti.' USING ERRCODE='42501';
  END IF;
  SELECT full_name INTO v_name FROM aureka_system.user_profiles WHERE user_id=auth.uid();
  SELECT * INTO v_asset FROM aureka_system.legal_signature_assets a
  WHERE a.asset_code=upper(trim(coalesce(p_asset_code,''))) FOR UPDATE;
  IF NOT FOUND OR v_asset.status IS DISTINCT FROM 'revoked' OR v_asset.revoke_reason IS DISTINCT FROM 'security_quarantine_public_source'
    OR (v_role <> 'ADMIN' AND (v_role IS DISTINCT FROM v_asset.required_role OR lower(trim(coalesce(v_name,''))) IS DISTINCT FROM lower(trim(v_asset.signer_name))))
  THEN RAISE EXCEPTION 'Aset tidak dapat diganti oleh akun ini.' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM aureka_system.legal_signature_assets a WHERE a.required_role=v_asset.required_role
    AND lower(trim(a.signer_name))=lower(trim(v_asset.signer_name)) AND a.status IN ('active','pending_authorization'))
  THEN RAISE EXCEPTION 'Aset pengganti sudah tersedia.' USING ERRCODE='55000'; END IF;
  IF p_mime IS NULL OR p_mime NOT IN ('image/png','image/webp') OR p_image_base64 IS NULL
    OR length(p_image_base64)>350000 OR length(p_image_base64)<16
    OR p_file_name IS NULL OR length(p_file_name) NOT BETWEEN 1 AND 120 OR p_file_name ~ '[[:cntrl:]/\\]'
  THEN RAISE EXCEPTION 'Gambar atau nama file tidak valid.' USING ERRCODE='22023'; END IF;
  BEGIN v_bytes:=decode(p_image_base64,'base64'); EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Format gambar tidak valid.' USING ERRCODE='22023'; END;
  IF octet_length(v_bytes) NOT BETWEEN 16 AND 262144 OR
    (p_mime='image/png' AND encode(substring(v_bytes FROM 1 FOR 8),'hex')<>'89504e470d0a1a0a') OR
    (p_mime='image/webp' AND (encode(substring(v_bytes FROM 1 FOR 4),'hex')<>'52494646' OR encode(substring(v_bytes FROM 9 FOR 4),'hex')<>'57454250'))
  THEN RAISE EXCEPTION 'Format atau ukuran gambar tidak valid.' USING ERRCODE='22023'; END IF;
  v_hash:=encode(pg_catalog.sha256(v_bytes),'hex');
  IF v_hash IN ('d98f47f9b2e8f67f3d3d1529edc6c0fec5ebf87b701e760203286d27711af9e0','abc9f4a144ac0f48f50c65bfb1dd99cb2b1a884829431cf6d2ceebf4ec915ed7','fbdcb1291bf4e214777550f78db3ba77e5720b7f8490175f8a7399c2bdb8152d','92155a780942cc9a2ea1ba061c8ddcb49e63f5c26af0d495672a1b81a3e3cbe4','1ef6d5d293a428b8d70317985bd8528016d64c34520566d2a0b7580f3f666fe7')
    OR EXISTS(SELECT 1 FROM aureka_system.legal_signature_assets a WHERE a.image_sha256=v_hash)
  THEN RAISE EXCEPTION 'Gunakan sumber baru yang belum pernah terekspos atau terdaftar.' USING ERRCODE='22023'; END IF;
  v_new_code:=v_asset.asset_code||'-R-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  INSERT INTO aureka_system.legal_signature_assets(asset_code,signer_name,signer_position,required_role,source_file_name,source_sha256,image_mime_type,image_data_base64,image_sha256,status)
  VALUES(v_new_code,v_asset.signer_name,v_asset.signer_position,v_asset.required_role,p_file_name,v_hash,p_mime,replace(encode(v_bytes,'base64'),chr(10),''),v_hash,'pending_authorization')
  RETURNING id INTO v_new_id;
  INSERT INTO aureka_system.legal_signature_asset_events(asset_id,event_type,actor_id,actor_role,note)
  VALUES(v_new_id,'seeded',auth.uid(),v_role,CASE WHEN v_role='ADMIN' THEN 'Sumber pengganti disiapkan Super Admin melalui jalur privat; memerlukan otorisasi terpisah oleh pemilik.' ELSE 'Sumber pengganti disediakan pemilik melalui jalur privat; memerlukan otorisasi.' END);
  RETURN jsonb_build_object('success',true,'asset_code',v_new_code);
END $function$
;
REVOKE ALL ON FUNCTION public.aureka_replace_quarantined_signature_asset(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.aureka_replace_quarantined_signature_asset(text,text,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.aureka_signature_asset_recovery_status()
RETURNS TABLE(asset_id uuid,quarantined boolean,owner_ready boolean,replacement_exists boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT aureka_system.can_approve_documents() THEN
  RAISE EXCEPTION 'Role tidak berwenang melihat status aset.' USING ERRCODE='42501';
 END IF;
 RETURN QUERY
 SELECT a.id,coalesce(a.status='revoked' AND a.revoke_reason='security_quarantine_public_source',false),
 EXISTS(SELECT 1 FROM aureka_system.user_profiles u JOIN aureka_system.app_roles r ON r.id=u.role_id
 WHERE u.is_active AND u.deactivated_at IS NULL AND NOT coalesce(u.must_change_password,false) AND r.is_active
 AND r.code=a.required_role AND lower(trim(u.full_name))=lower(trim(a.signer_name))),
 EXISTS(SELECT 1 FROM aureka_system.legal_signature_assets b WHERE b.id<>a.id AND b.required_role=a.required_role
 AND lower(trim(b.signer_name))=lower(trim(a.signer_name)) AND b.status IN ('active','pending_authorization'))
 FROM aureka_system.legal_signature_assets a;
END $$;
REVOKE ALL ON FUNCTION public.aureka_signature_asset_recovery_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.aureka_signature_asset_recovery_status() TO authenticated;

