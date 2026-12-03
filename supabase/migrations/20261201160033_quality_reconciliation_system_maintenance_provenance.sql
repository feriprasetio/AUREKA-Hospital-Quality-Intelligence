ALTER TABLE aureka_quality.quality_reconciliation_audit ADD COLUMN system_actor text;
ALTER TABLE aureka_quality.quality_reconciliation_audit ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE aureka_quality.quality_reconciliation_audit ADD CONSTRAINT reconciliation_audit_actor_required CHECK ((actor_id IS NOT NULL AND system_actor IS NULL) OR (actor_id IS NULL AND nullif(btrim(system_actor),'') IS NOT NULL));
ALTER TABLE aureka_quality.quality_reconciliation_warning_reviews ADD COLUMN system_actor text;
ALTER TABLE aureka_quality.quality_reconciliation_warning_reviews ALTER COLUMN reviewed_by DROP NOT NULL;
ALTER TABLE aureka_quality.quality_reconciliation_warning_reviews ADD CONSTRAINT reconciliation_warning_actor_required CHECK ((reviewed_by IS NOT NULL AND system_actor IS NULL) OR (reviewed_by IS NULL AND nullif(btrim(system_actor),'') IS NOT NULL));
-- Human RPCs can replace a system review without creating conflicting attribution.
CREATE OR REPLACE FUNCTION aureka_quality.clear_system_warning_actor() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$ BEGIN IF NEW.reviewed_by IS NOT NULL THEN NEW.system_actor:=NULL; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION aureka_quality.clear_system_warning_actor() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER clear_system_warning_actor BEFORE INSERT OR UPDATE ON aureka_quality.quality_reconciliation_warning_reviews FOR EACH ROW EXECUTE FUNCTION aureka_quality.clear_system_warning_actor();
NOTIFY pgrst,'reload schema';
