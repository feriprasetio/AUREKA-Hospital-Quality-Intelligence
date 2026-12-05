# AUREKA UI/UX Rehabilitation — roadmap and acceptance ledger

Baseline: catalogue desktop 4 December 2026, 68 captured screens plus 14 unverified routes; source baseline f749a0398bd64dca392095d572701ea1e89416a0. Do not publish clinical screenshots, identifiers or private conversations. The catalogue is visual evidence, not proof of clinical data completeness.

## Release increments

| Stage | Scope | User-visible acceptance gate |
| --- | --- | --- |
| 1 — Shared UI & navigation | Sidebar, header, module search, breadcrumbs, contextual tabs, loading feedback | Clear active destination; visible module search; long labels readable; overflow controls operable; no route or access regression |
| 2 — Responsive/accessibility | Desktop, tablet, phone, dark mode, text size, keyboard and focus | 360/390/768/1280/1366/1920 px, both modes, enlarged text, no unintended document overflow, touch targets 44px |
| 3 — Dashboard & visualization | Dashboard, analytics, KPI, charts, period filters | Meaningful priorities and drill-down; zero distinguished from unavailable; existing formulas and units retained |
| 4 — Tables/data management | Tables, filtering, sorting, pagination, exports | Clear headings, readable columns, accessible scrolling, complete totals and export parity |
| 5 — Forms/workflows | Dialogs, imports, validation, editing, save/retry | Labels, safe confirmations, clear errors, no accidental duplicate writes or loss of input |
| 6 — Module rehabilitation | Every public/internal catalogue screen and uncaptured destination | Screen-by-screen route, layout and interaction evidence; verify each role and unit scope |
| 7 — Performance/reliability | Request cancellation, timeout, loading, error, query profiling | No indefinite spinner; explicit failure and safe retry; representative latency and no stale scope; prioritize known blockers throughout earlier stages |
| 8 — Public/auth | Landing, login, registration, reset, incident reporting, verification | Working public routes, safe error messages and approved public aggregates only |
| 9 — Final QA/release | All flows, devices, themes, roles, data contracts | CI, build, visual UAT, authorization negative cases, deployed SHA and rollback evidence |

## Stage 1 increment, PR #748

- Maintain the existing Arktik theme, surface ownership, canonical module registry, permissions, clinical calculations and database.
- Distinguish module search from data search with an explicit visible label, icon and keyboard shortcut; support common hospital abbreviations using authorized metadata only.
- Improve sidebar child typography, wrapping, target height, focus and active marker; remove duplicate breadcrumb text and mark current location.
- Strengthen contextual tab active marker; provide left/right controls only for overflowing strips, respect motion preference, retain keyboard operation.
- Previous recovery increment in this PR adds cancellation, timeout, retry and paginated candidate display for clinical/death audit, results timeout and slow-loading guidance.
- Previous CI: 1220 passing and one failing source-contract assertion (filter moved to helper). Updated the assertion to require use of the helper and its planned-destination exclusion, with behavioral tests for unauthorized and planned destinations. New head CI and actual browser acceptance are separate and still require evidence.

## Stage 1 manual verification checklist

- [ ] Desktop/tablet/phone: header label and data search remain readable; no horizontal document overflow, including 360px with search text entered.
- [ ] All eight category groups: active item, expanded/collapsed behavior, long label wrap, keyboard focus, no unreachable module.
- [ ] Contextual tabs: selected route, both levels, overflow at 360/768px, scroll controls, disabled endpoints, reduced motion, no clipped focus.
- [ ] Breadcrumb: Dashboard has no duplicate label; other pages show current location.
- [ ] Module search: PMKP/SDM/IHT and keyboard arrows; only authorized destinations; no patient records.
- [ ] Switch scope, role, back/forward, deep link and reload: preserve authorized route semantics, no stale data.
- [ ] Both Arktik modes, compact/comfortable/spacious density, large text.
- [ ] CI, TypeScript, build, isolated browser and owner acceptance. Record exact head/deployed SHA before declaring release accepted.

No schema, RLS, clinical formula or production records changed in this increment. No claim of full visual or production acceptance until evidence is recorded. Known unresolved routes include Case Mix, Visite Dokter, SPM, reconciliation, clinical/death audit and results; timeout recovery is not proof of query performance repair.


## Stage 2 increment — narrow-phone layout and shared dialog

Stage 1 head b6f546bc2dc45da97e53101439ed53c4e47c9709 passed all six PR workflows, including production/isolated build and Chromium synthetic smoke. It was not merged or deployed. Stage 2 is stacked on PR #748 to keep changes reviewable.

- Header at <=420px uses a dedicated brand/account row, service row, and full-width search row. Keep 44px targets, safe-area spacing and existing module/data search distinctions; no role or navigation-position changes.
- Shared AurekaModal follows visualViewport height/offset at normal scale, cleans up listeners, and does not disable pinch zoom. Header/footer can shrink and scroll; body remains independently scrollable. CSS uses existing theme tokens and native keyboard behavior.
- Regression assertions and synthetic Chromium checks added for 320/360/390/412/430px in light/dark mode, header geometry, visible search and simulated short viewport with dialog open.
- These checks simulate viewport resizing, not the actual iOS/Android keyboard. Real-device keyboard, zoom, assistive technology, cross-module visual review and production acceptance remain open.
- No schema, permissions, clinical calculations, production records or user-saved layout preferences changed. No new stylesheet or dependency introduced.


## Stage 2 correction and Stage 3 increment — dashboard hierarchy

Stage 2 head 4aedf6654d57b5e8058bef329df44be066deca1e: five of six PR workflows passed; Chromium failed at 320px because the legacy import button rule forced grid-row:1 despite its named grid area. Removed the redundant row override; retain the browser geometry assertion. Revalidation remains required.

Stage 3:
- Move action queue to the first analytics panel, with active / unavailable / zero categories and explicit status filters. Counts in filter buttons represent categories, not summed people, indicators or records. Stable order within each status; same authorized destinations and existing deep links.
- Show per-source readiness and failed-source retry near the dashboard heading; no clinical metric substituted with zero. Readiness means a successful read, not a timestamp guarantee.
- Use responsive KPI columns and text legend for met, unmet and unevaluated profiles. Preserve the existing denominator and official/preview behavior.
- Expose the complete daily value series as a disclosure under long charts; retain all existing monthly drilldowns and gaps. Current-year reporting scope and PIC 2026 transition are unchanged; historical-period selection is not implemented in this increment.
- Add unit tests and synthetic Chromium filter/recovery checks; no production data used. CI and manual device/visual acceptance remain open.


## Stage 3 CI correction and Stage 4 increment — data tables

Stage 3 head a66b7369de2db656fa1424c3708b0f4276d2625f: security and patient safety passed; four workflows stopped at one obsolete source assertion in unified-import-center-ui.test.mjs requiring grid-row:1. Updated the assertion to check all named areas including the narrow layout and prohibit a conflicting explicit grid row. Real browser geometry checks remain unchanged.

Stage 4:
- WorkspaceTableViewport: visible guidance only when horizontal overflow exists; controls linked to the viewport by accessible IDs, arrow/Home/End keyboard access, observe direct children, retain grouped/rowspan and editable tables rather than assigning misleading mobile labels.
- Increase table scroll buttons to 36px desktop and 44px on touch/mobile using existing semantic theme tokens.
- ContinuumReadGrid: clearer search and clear action, filter wording, truthful loaded/filtered totals and zero-results state, first/previous/next/last navigation, page number and clamping when the loaded dataset shrinks.
- Added regression source assertions and synthetic browser empty/search-clear checks. Existing grid filtering/sorting before pagination and adapter-controlled columns retained.
- Scope: these improvements affect consumers of the two shared components. Legacy module-specific tables, DOM-only sorting, server pagination and export parity still need module-by-module review. No data writes, schema, role, formulas or export changes; no claim of full module coverage. Latest CI and production acceptance pending.


## Stage 4 typecheck correction and Stage 5 increment — form workflow

Stage 4 head 06a23a4e336a8294ec500d8a26cc612f19853264: unit tests passed; TypeScript rejected tr.cells because the selector inferred Element. Corrected querySelectorAll<HTMLTableRowElement>. Security passed; the five other workflows failed or stopped at typecheck. Browser revalidation remains required.

Stage 5:
- SPM: synchronous in-flight guard for monthly, annual and configuration writes; prevent close/backdrop/Escape while saving, disable modal fields and show progress.
- Patient safety: single in-flight guard across incident, investigation and survey saves; incident form cannot be discarded during save; explicit status/error announcements. Existing draft redaction and closure validation preserved.
- Staff directory: shared guard for edit/status/import; dirty-edit confirmation, disable edit fields during save, release lock in finally even when status update throws. Existing updated_at conflict checks preserved.
- QualityWorkbookImportPanel: serialize file read/preview/mapping/commit/cancel; indicate actual stage and row range; distinguish unconfirmed commit from pre-commit failure. UnitMappedWorkbookDialog prevents dismissal during child processing and accidental backdrop close. Existing master replacement approval and server-side validation retained.
- Additional source regression tests. This is frontend interaction protection, not server idempotency, transaction rollback or global navigation blocking. Other import dialog wrappers and module-specific forms still require targeted audit. No new PHI persistence, data writes executed, schema or formula modifications. New CI and real-device acceptance pending.


## Stage 5 browser correction and Stage 6 increment — targeted module rehabilitation

Stage 5 head afa2604dbbdb519f46c2821312b5783a0f9ff282: five of six workflows passed (including unit, regression, typecheck/build and security); Chromium failed the narrow-header brand visibility check. A later legacy max-width:380px rule hid .arcticHome. Removed it; retain real geometry check and use visible spatial theme settings for both-mode tests.

Catalog, 4 Dec 2026, page 2: 14 undocumented screens, of which two (appearance settings and NARA) were excluded for private history, not demonstrated defects. Twelve other entries cover loading/geometry instability. This is a targeted increment, not new production captures of the 68 documented screens.

- ICD-10 and Case Mix: HistoricalClinicalIntelligence now has a bounded read, explicit error/retry panel and shared accessible table scrolling; numeric/clinical definitions and suppression thresholds remain untouched.
- Visite and discharge: PatientCarePatternPanel and ClinicalEventSummary use bounded reads and shared table viewport for doctor/observations; no alteration of source or clinical formulas.
- Readmission and LOS/overview: same bounded read boundary, existing filters and scope checks retained.
- Quality reconciliation: cancel superseded/unmounted list reads, timeout after 45s and existing retry panel; writes unaffected.
- SPM: bound indicator/measurement/room reads after existing ensure_spm_profile setup RPC. Source integration gets a separate 30s read boundary and falls back to the existing warning, retaining standalone SPM when the integration fails. The profile setup RPC may have side effects and is intentionally not retried or timed out by the new helper. Scope/role filters remain.
- New read-only helper and behavior tests: successful/error responses, hung transport, cancellation, late resolution and pre-aborted requests. Transport cancellation is best effort, not a database statement timeout; 45s is a UI recovery deadline, not guaranteed faster queries.
- Earlier stage addressed ClinicalDeathAuditWorkspace and QualityResultsWorkspace; production verification still pending. Unified import stability, other special module layouts, private settings and NARA paths, actual desktop/mobile visual checks, and full catalog re-capture remain outstanding. No production reads/writes performed or permissions/database changes. Latest CI pending.


## Stage 7 increment — Performance & Reliability

Stage 6 head 6e540a631f55656ff604b4dfa5e93bf470a8c5eb: all six CI workflows passed, including synthetic Chromium checks. Production and real-device acceptance remains open.

- Home shell: replace 17 unconditional speculative code imports with at most three likely chunks for manager roles, two for PIC/validator, none for other roles. Wait for authenticated workspace and idle time; skip data saver, slow-2g/2g/3g and hidden documents; cancel pending scheduled work on scope exit. An already-started import cannot be aborted. On-demand routes remain available; un-warmed routes may need a first-visit download. No data prefetch or authenticated result cache.
- Legacy table sorter: parse each selected cell once per sort rather than each comparator call; use Set membership for reconciliation of row identities; skip global table scans triggered by unrelated DOM mutations. Existing page-only DOM sort behavior retained, not a replacement for server or full dataset sort.
- Shared read grid: precompute sort keys once per matching row per selected sort column, preserve missing-value and stable tie ordering. Memoize filtered/sorted rows for page-only changes within a mounted view; no persistent data cache.
- Dashboard: apply read-only deadline to its independent sources; timeout shows existing unknown/error recovery and never reports zero for a failed source. No automatic retry or clinical write cancellation.
- Tests: synthetic 2,000-row sort checks exact order and 2,000 evaluations per selected column; source contracts for bounded prefetch, local grid reuse, DOM scanning and dashboard deadlines. New CI pending.
- Limits: no measured production speed-up or transferred-byte benchmark yet. Database query changes, private data caching, cross-session reuse and server-side idempotency deliberately excluded pending profiling and scope-specific validation. Next: public portal/authentication, then full QA.


## Stage 8 increment — Public Portal & Authentication

Stage 7 head c357d6c3399374d33df448251554fb98009c95f8: all six workflows passed, including isolated Chromium smoke. Production speed benchmark and real-device verification remain outstanding.

- Approved public feed and certificate lookup: separate 30-second read deadlines; existing public feed-only cache retained, and verification retry occurs in-page instead of reloading the whole application.
- Signup unit directory: bounded read, one effect-driven retry rather than duplicate requests; active database units and existing eligibility checks retained.
- Auth actions: synchronous in-flight guard across login, signup, resend, reset, password recovery and first-login password change; finally releases pending state on exceptions. Disable inputs/switch controls during requests; clear password on successful login/signup and when switching modes. Surface session/profile restoration failure. Force-password cannot bypass missing session/profile and only proceeds after active matching profile confirms completion.
- Public incident QR: distinguish missing code, invalid link and unavailable lookup; in-page retry; validate real non-future date, incident category, required narrative and payload limits; disable controls during submit, prevent duplicate in-flight request, require server ok/reference before success, preserve uncertain outcome and direct reporter to Tim KP instead of encouraging another submission. No new persistent sensitive storage.
- Tests: source contracts and isolated browser QR test with mock success and duplicate-submit attempts, no real report or credential changes. No schema/RLS, auth provider, token policy, password requirement, or clinical workflow changes. No server-side idempotency claim. Auth mutations intentionally have no arbitrary timeout or automatic retry; real signup/email, expired session, QR and uncertain outcome scenarios remain for acceptance testing. Latest CI pending.


## Stage 9 — Final QA and release gate (2026-12-05)

Stage 8 head 06ab15a9f5ed96844bf3ceae7172b8c23b7ac7fd: five of six workflows passed, including TypeScript/build. Chromium stopped at an Illegal invocation in the QR fixture because an HTMLInputElement setter was called on a textarea. Corrected the test helper to support HTMLTextAreaElement without weakening the validation assertions (89b85faafdd1ff1afaa9e9ce6b1bd2b3a928acc6). Subsequent head ff8b84ded0d82715bcd583ab70365fbd4f608975 adds QR lookup failure/recovery, missing-reference outcome, retained fields, duplicate-submit protection and 320px login/recovery/signup navigation checks. Results must be evaluated at the latest exact head.

### Release coverage and acceptance ledger

| Gate | Evidence required | State before final review |
| --- | --- | --- |
| G1 — repository validation | All six workflows green on the same final head; TypeScript, unit, regression, security, build, isolated Chromium | Await final-head results |
| G2 — responsive synthetic UI | 12 primary destinations x 4 widths (320/390/820/1440) x 2 themes; header at 320/360/390/412/430; short visible modal | Included in smoke; not a real-device test |
| G3 — access/UI routing | Eight role fixtures, allowed destinations, dashboard permission, role login/logout | Included in smoke; not live RLS verification |
| G4 — public/auth recovery | QR, public publication, certificate/document verification, login/recovery/signup states | Synthetic scenarios; real email and session verification outstanding |
| G5 — functional/clinical parity | Representative authorized test accounts, source reconciliation, complete counts, formulas and export parity, failure/recovery, import and save with disposable test data | Owner UAT required; no production mutation |
| G6 — full catalogue | Revisit 68 baseline captures and 12 previously unstable routes; check two private routes without capturing private history | Outstanding; no production recapture |
| G7 — actual device and performance | Android/iOS keyboard and zoom, assistive technology, real desktop/tablet, representative latency/transfer metrics | Outstanding |
| G8 — deployment approval | Approved release head, rollback reference, deployment health check and sanitized evidence | Not deployed |

### Controlled release procedure

1. Review PR #748 and its exact head. Require all six CI workflows green at that SHA, not combined results from previous commits. Recheck base compatibility and repository rules; do not bypass checks or push directly to main.
2. Use a controlled preview or approved test environment for owner UAT. Use synthetic/test records, scoped accounts, no identifiers or private screenshots in the repository. Verify all applicable roles and the previously unstable catalogue destinations. Confirm expected clinical calculations, filters, exports and authorized access; do not use actual patient data for write tests.
3. Resolve blockers before approval: indefinite loading, incorrect values or stale scope, unintended navigation, unexpected access, duplicate transactions, lost draft, inaccessible controls, or failure to distinguish unknown results from zero. Record browser/device, route, scope (non-identifying), expected/actual and resolution SHA.
4. After explicit release approval and successful gates, merge through PR. Record previous known-good main SHA and deployed SHA; check portal, authentication, authorized navigation, read-only data and smoke on the actual deployment. If a critical regression occurs, revert through repository workflow to known-good revision rather than improvising production data changes.
5. Close this work only after the approved release and UAT evidence. No claims of 100% bug-free, server idempotency, real-device compatibility or measured production speedup based solely on synthetic CI.

The PR diff contains no database migration or dependency manifest changes. The final QA increment is primarily verification, not a new redesign. All nine stages have been initiated; production acceptance and deployment are not yet complete.
