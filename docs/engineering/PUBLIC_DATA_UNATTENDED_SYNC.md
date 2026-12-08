# Historical: unattended public data synchronization

Superseded by [live public dashboard](PUBLIC_LIVE_DASHBOARD.md). The scheduled workflow is removed; do not configure or activate it. Retained for historical traceability only.

The scheduled GitHub Actions job runs every six hours (and via workflow dispatch) on main, independently of the browser. It uses the same aggregate reader, period-selection algorithm, and authenticated write RPC as the control center. It never uses a service-role key, does not retrieve raw clinical rows, emits only domain/period/status, and does not grant publication consent. Existing independent source attestation and Director policy remain mandatory. Each domain is isolated; rejected writes never fall back to an older period. No new package dependency.

Activation (operator-owned, after migration 20261208090057_public_data_automatic_sync.sql and synthetic UAT):
1. Provision a dedicated active automation identity through approved institutional account process; authorize appropriate hospital aggregate scope using existing roles/permissions. Do not reuse an individual's account. Record the expected UUID.
2. Set repository Actions secrets AUREKA_PUBLIC_SYNC_EMAIL and AUREKA_PUBLIC_SYNC_PASSWORD, and variable AUREKA_PUBLIC_SYNC_ACTOR_ID. Configure the existing production publishable key variable/secret (never service role).
3. Set AUREKA_PUBLIC_SYNC_ENABLED=true only after review. Run workflow manually once; check success and authorized register. Disable the variable to stop jobs; disable Director policy or withdraw publication separately. The workflow ships disabled by default.
4. Confirm no unapproved fields reach the anonymous public feed; test stale data, zero/absent data, withdrawal, unauthorized identity and unavailable source with synthetic records. Do not put live clinical data in CI.

Domain inventory: existing publishable contracts are INM, safety and risk. SPM has a separate annual/room-scoped measurement contract and ready/validated shared source; publishing it requires a validated-only hospital-wide projection and review policy. Clinical Pathway compliance is already represented by INM KCP, not a substitute for the full CP module. SKM must have a confirmed canonical survey source and approved respondent aggregation. Other modules (IMPRS/IMPU, accreditation, PPI, OPPE, education, case mix) require individually approved contracts. A module's internal availability is not publication consent. Do not automatically expose raw data or label unavailable metrics as zero.

The job, migration and policy are separate release gates. CI tests prove deterministic orchestration, not production authorization or actual scheduler activation.
