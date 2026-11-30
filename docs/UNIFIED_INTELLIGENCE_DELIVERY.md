# AUREKA Unified Intelligence — DOCX v1.0 traceability register

Source: AUREKA_Unified_Intelligence_Architecture_Engine_Integration_v1.0.docx, 29 November 2026, pages 29–48. Audit baseline `6934c21b5a7e86bd48dd2d5069cbdcb024a36f81`. Corrected engine IDs and relation names; previous ledger retained in Git history. This is a conservative evidence inventory, not an independent acceptance certificate.

- P = partial implementation or observed baseline; targeted implementation evidence where linked, otherwise unverified baseline observation.
- U = unresolved or not verified against the exact acceptance criteria, not necessarily absent.
- B = source dependency blocked.
- Accepted = **0/100 documented**. Partial 82, unresolved 17, blocked 1. No change to denominator. These are relation-level evidence categories, not a weighted engineering completion percentage. Deployment and synthetic parser/SQL tests do not establish positive authenticated UAT. Do not convert this register to a completion claim.
- Every row still requires the blueprint DoD: source/grain, permission, traceability, positive/negative/empty test, canonical source, and QA artifact. Preserve UAT owner, date, build, fixture, actual/expected, scope and evidence in subsequent updates. External SIMRS source access is not available; do not infer clinical records.
- Latest confirmed deployment at audit start: [aa2fbe6](https://github.com/feriprasetio/AUREKA-Hospital-Quality-Intelligence/actions/runs/46345196414); latest minutes commit CI still separate.
- Migration content reconciliation remains unresolved; see [migration audit](engineering/MIGRATION_CONTENT_RECONCILIATION_2026-11-29.md).

| ID | Engine | Relation | Evidence state | Evidence | Remaining acceptance gap |
|---|---|---|---|---|---|
| I001 | E01 | Logbook → Patient 360 | P | [ENC](engineering/CANONICAL_ENCOUNTER_REVIEW.md) | Encounter verified and positive scoped UAT |
| I002 | E01/E08 | Clinical pathway → Patient 360 | P | [JOURNEY](engineering/APPROVED_ENCOUNTER_JOURNEY.md) | Pathway version and patient episode UAT |
| I003 | E01/E08 | Audit klinis → Patient 360 | P | [JOURNEY](engineering/APPROVED_ENCOUNTER_JOURNEY.md) | Unmatched finding review and UAT |
| I004 | E01/E08 | Audit kematian → Patient 360 | P | [JOURNEY](engineering/APPROVED_ENCOUNTER_JOURNEY.md) | End encounter validation and UAT |
| I005 | E01/E10 | Insiden → Patient 360 | P | Baseline observation; reverify | Incident permissions and narrative exclusion UAT |
| I006 | E01/E09 | Real Cost → Patient 360 | P | [COST](engineering/REALCOST_CANONICAL_COVERAGE.md) | Verified SEP/encounter linkage, not candidate alone |
| I007 | E02 | Konsultasi IGD → Pola Perawatan | P | [JOURNEY](engineering/APPROVED_ENCOUNTER_JOURNEY.md) | Source ingestion and verified intervals |
| I008 | E03/E04 | Logbook → Visite/Pemulangan | P | [EVENT](engineering/REVIEWED_CLINICAL_EVENTS.md) | Actual time source ingestion and live review |
| I009 | E02/E05 | Rekam medis → Pola Perawatan | P | [COHORT](engineering/APPROVED_ENCOUNTER_ANALYTICS.md) | Canonical ICD and planned readmission exclusions |
| I010 | E01/E10 | Keluhan → Patient 360 | B | No targeted evidence | Verified complaint identity/source unavailable |
| I011 | E02 | Lab/radiologi → Journey | P | [EVENT](engineering/REVIEWED_CLINICAL_EVENTS.md) | Order/result source, exam taxonomy and incomplete orders |
| I012 | E02 | Farmasi → Journey | P | [EVENT](engineering/REVIEWED_CLINICAL_EVENTS.md) | Order/dispense source and cancelled orders |
| I013 | E02/E05 | Transfer → Journey | P | [TRANSFER](engineering/CANONICAL_INTERNAL_TRANSFER.md) | Live source and cross-unit UAT |
| I014 | E06/E07 | INM → Landing | P | [INM](engineering/INM_SERVER_CALCULATION.md) | Validated positive publication parity UAT |
| I015 | E06/E14 | Indikator → SPM | P | [SPM](engineering/SPM_SHARED_SOURCE.md) | Definition/cohort equivalence UAT |
| I016 | E06/E13 | Indikator → OPPE | P | Baseline observation; reverify | Attribution and eligible denominator UAT |
| I017 | E06/E14 | Indikator → Area Prioritas | U | No targeted evidence | Versioned priority mapping and overlap test |
| I018 | E06/E12 | Indikator → RTL | P | [RTL](engineering/SOURCE_FIRST_IMPROVEMENT.md) | Metric revision gap and candidate dedup |
| I019 | E06/E11 | Indikator → Risiko | P | [REVIEW](engineering/INDICATOR_RISK_TRAINING_REVIEW.md) | KRI trend, threshold alert and authenticated UAT |
| I020 | E06/E16 | Indikator → SPO | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Effective document version and target UAT |
| I021 | E06/E15 | Indikator → IHT | P | [REVIEW](engineering/INDICATOR_RISK_TRAINING_REVIEW.md) | Independent gap calculation, education intake and UAT |
| I022 | E06/E17 | Indikator → Kinerja PIC | P | Baseline observation; reverify | Separate reporting and clinical performance UAT |
| I023 | E06 | Usulan indikator → Master | P | Baseline observation; reverify | Reactivation duplicate and version UAT |
| I024 | E06/E17 | Validasi → Infografik | P | Baseline observation; reverify | Freshness, denominator and parity UAT |
| I025 | E08/E06 | Audit CP → Indikator | U | No targeted evidence | Equivalent metric mapping with missing evidence rule |
| I026 | E08/E09 | CP → Real Cost | P | [COST](engineering/REALCOST_CANONICAL_COVERAGE.md) | Verified episode and pathway version/cost reconciliation |
| I027 | E08/E04 | CP → LOS | P | [COHORT](engineering/APPROVED_ENCOUNTER_ANALYTICS.md) | Pathway-specific stratified cohort |
| I028 | E08/E05 | CP → Readmisi | P | [COHORT](engineering/APPROVED_ENCOUNTER_ANALYTICS.md) | Pathway and planned/unplanned follow-up cohort |
| I029 | E08/E10 | Audit kematian → Safety | U | No targeted evidence | Human reviewed incident candidate |
| I030 | E08/E11 | Audit klinis → Risiko | U | No targeted evidence | Finding to existing risk review |
| I031 | E08/E12 | Audit klinis → RTL | P | [RTL](engineering/SOURCE_FIRST_IMPROVEMENT.md) | Finding granularity and shared status UAT |
| I032 | E02/E13 | Konsultasi IGD → OPPE | U | No targeted evidence | Distinct requesting and consulting doctor attribution |
| I033 | E09/E05 | Real Cost → ICD | P | [COST](engineering/REALCOST_CANONICAL_COVERAGE.md) | Primary diagnosis cohort and aggregate reconciliation |
| I034 | E09/E04 | Real Cost → LOS | P | [COST](engineering/REALCOST_CANONICAL_COVERAGE.md) | Canonical episode verified cost and LOS |
| I035 | E09/E05 | Real Cost → Luaran | U | No targeted evidence | Outcome/cost cohort and adjustment |
| I036 | E08/E13 | Audit klinis → FPPE | U | No targeted evidence | Assessor-reviewed finding candidate |
| I037 | E10 | QR report → Insiden | P | Baseline observation; reverify | Duplicate submission and conversion UAT |
| I038 | E10 | Insiden → Investigasi | P | [SAFETY](engineering/INCIDENT_IMPROVEMENT_TRACE.md) | Draft/final investigation UAT |
| I039 | E10/E11 | Insiden → FMEA reaktif | P | [SAFETY](engineering/INCIDENT_IMPROVEMENT_TRACE.md) | Scoped source drilldown UAT |
| I040 | E10/E11 | RCA → Risiko | U | No targeted evidence | Reviewed causal factor mapping |
| I041 | E11 | Risiko → FMEA proaktif | P | Baseline observation; reverify | Scoring version trace and UAT |
| I042 | E11 | FMEA → RTP | P | [SAFETY](engineering/INCIDENT_IMPROVEMENT_TRACE.md) | Explicit failure-mode/mitigation evidence |
| I043 | E11/E12 | RTP → RTL | P | [RTL](engineering/SOURCE_FIRST_IMPROVEMENT.md) | Multi-risk dedup positive UAT |
| I044 | E12/E11 | RTL → Risiko residual | P | [CLOSURE](engineering/ACTION_EFFECTIVENESS_CLOSURE_GUARD.md) | Longitudinal control evaluation |
| I045 | E10/E11 | Insiden berulang → Alert | P | [SAFETY](engineering/INCIDENT_IMPROVEMENT_TRACE.md) | Approved recurrence rule, dedup alert |
| I046 | E10/E11 | Survei kultur → Risiko | U | No targeted evidence | Scoped suppressed domain risk candidate |
| I047 | E10/E15 | Survei kultur → IHT | U | No targeted evidence | Aggregate reviewed learning need |
| I048 | E10/E16 | Insiden → SPO | U | No targeted evidence | Final finding revision request |
| I049 | E07/E10/E11 | Safety/Risk → Landing | P | [PUBLIC](engineering/PUBLICATION_SOURCE_CONTRACT_GUARD.md) | Snapshot parity, period semantics, approval UAT |
| I050 | E01/E13 | Master staf → Logbook | P | Baseline observation; reverify | Effective assignment and historical name UAT |
| I051 | E13 | Master staf → OPPE/FPPE | P | Baseline observation; reverify | Staff assignment and mutation UAT |
| I052 | E13 | OPPE → FPPE | U | No targeted evidence | Assessor-reviewed OPPE finding candidate |
| I053 | E13 | FPPE → OPPE | U | No targeted evidence | Next-period immutable follow-up |
| I054 | E13/E15 | OPPE/FPPE → IHT | P | [LEARN](engineering/STAFF_LEARNING_EVIDENCE.md) | Approved recommendation workflow |
| I055 | E15/E13 | IHT → Profil staf | P | [LEARN](engineering/STAFF_LEARNING_EVIDENCE.md) | Attendance/certificate identity UAT |
| I056 | E13/E12 | Tim/SK → Owner RTL | U | No targeted evidence | Effective assignment and delegation |
| I057 | E13/E11 | Tim/SK → Owner risiko | U | No targeted evidence | Effective owner review |
| I058 | E13/E10 | Master staf → Survei | P | [LEARN](engineering/STAFF_LEARNING_EVIDENCE.md) | Named consent/scope and anonymous separation UAT |
| I059 | E17 | Pelaporan → Kinerja PIC | P | Baseline observation; reverify | Timing, completeness and scope UAT |
| I060 | E16/E13 | Rapat → Profil staf | P | [MEETING](engineering/MEETING_STAFF_EVIDENCE.md) | Actual attendance reconciliation UAT |
| I061 | E08/E13 | Audit klinis → Profil staf | P | Baseline observation; reverify | Explicit performer finding attribution UAT |
| I062 | E14/E12 | Prioritas → Program tahunan | P | Baseline observation; reverify | Multi-priority activity dedup |
| I063 | E12/E17 | Program tahunan → Timeline | P | Baseline observation; reverify | Schedule parity UAT |
| I064 | E12 | Rekomendasi Ketua PMKP → RTL | P | Baseline observation; reverify | Issuer/version and assignment UAT |
| I065 | E12 | Rekomendasi Direksi → RTL | P | Baseline observation; reverify | Authority and single-action UAT |
| I066 | E12 | Rekomendasi Dewan → RTL | P | Baseline observation; reverify | Board scope UAT |
| I067 | E10/E12 | Investigasi → RTL | P | [RTL](engineering/SOURCE_FIRST_IMPROVEMENT.md) | Final finding evidence and closure UAT |
| I068 | E11/E12 | FMEA/RTP → RTL | P | [RTL](engineering/SOURCE_FIRST_IMPROVEMENT.md) | Unique action source parity UAT |
| I069 | E08/E12 | Audit klinis → RTL | P | [CLOSURE](engineering/ACTION_EFFECTIVENESS_CLOSURE_GUARD.md) | Finding-level outcome evidence |
| I070 | E16/E12 | Notulen → RTL | P | [MINUTES](engineering/FINAL_MINUTES_DECISIONS.md) | Positive final-decision workflow UAT |
| I071 | E12/E17 | RTL → Dashboard | P | Baseline observation; reverify | Drilldown totals and overdue parity |
| I072 | E12/E16 | RTL → Sekretariat | P | [MINUTES](engineering/FINAL_MINUTES_DECISIONS.md) | Next-agenda follow-up UAT |
| I073 | E12/E06 | RTL → Efektivitas mutu | P | [CLOSURE](engineering/ACTION_EFFECTIVENESS_CLOSURE_GUARD.md) | Versioned comparable baseline/follow-up |
| I074 | E12/E17 | RTL → Laporan manajemen | P | Baseline observation; reverify | Snapshot export reconciliation |
| I075 | E15 | Timkordik → Orientasi | P | Baseline observation; reverify | Participant and institution eligibility UAT |
| I076 | E15 | Orientasi → Sertifikat | P | Baseline observation; reverify | Attendance/evaluation/approval eligibility UAT |
| I077 | E15 | IHT → Sertifikat | P | Baseline observation; reverify | Signed revision and revocation UAT |
| I078 | E07/E15 | Sertifikat → Landing | P | Baseline observation; reverify | Invalid/revoked verification UAT |
| I079 | E15/E06 | IHT → Indikator edukasi | U | No targeted evidence | Eligible denominator equivalence |
| I080 | E16 | Sekretariat → Undangan PIC | P | [MEETING](engineering/MEETING_STAFF_EVIDENCE.md) | Effective assignment and agenda dedup UAT |
| I081 | E16 | Undangan → Absensi | P | [MEETING](engineering/MEETING_STAFF_EVIDENCE.md) | Actual attendance UAT |
| I082 | E16/E12 | Notulen → Rekomendasi/RTL | P | [MINUTES](engineering/FINAL_MINUTES_DECISIONS.md) | Revision-specific decision and recommendation UAT |
| I083 | E16/E08 | SPO → Clinical pathway | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Template step pinning and effective version UAT |
| I084 | E16/E06 | SPO → Indikator | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Definition version pinning UAT |
| I085 | E16/E11 | SPO → FMEA | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Process/control history UAT |
| I086 | E16/E15 | SPO → IHT | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Learning need and completion workflow |
| I087 | E08/E16 | Audit → Revisi SPO | P | [SPO](engineering/SPO_VERSION_REFERENCES.md) | Formal revision request and approval workflow |
| I088 | E16 | Legal Assets → Ekspor | P | Baseline observation; reverify | Authorized signatory and export manifest UAT |
| I089 | E17 | Semua domain → Dashboard | P | Baseline observation; reverify | Complete cross-domain metric parity |
| I090 | E17 | Semua domain → NARA | P | Baseline observation; reverify | Allowlist/source freshness and persona UAT |
| I091 | E18 | Semua domain → Metadata statistik | P | Baseline observation; reverify | Uniform coverage denominator |
| I092 | E18 | Semua domain → Audit log | P | Baseline observation; reverify | Minimal audit coverage and request identity |
| I093 | E06/E17 | Semua domain → Report Studio | U | No targeted evidence | Reproducible aggregate snapshot manifest |
| I094 | E06/E17 | Semua domain → Infografik | P | Baseline observation; reverify | All chart/table contracts parity |
| I095 | E17 | Semua domain → Global search | P | Baseline observation; reverify | Search authorization and private snippets UAT |
| I096 | E18/E17 | Semua domain → Notifikasi | P | Baseline observation; reverify | Rule-revision dedup alert UAT |
| I097 | E17 | Mutu/klinis/risiko → Direksi | P | Baseline observation; reverify | Scoped exception and trend UAT |
| I098 | E12/E17 | Program/RTL → Dewan | P | Baseline observation; reverify | Board data minimization UAT |
| I099 | E01/E18 | Master ruangan → Semua | P | Baseline observation; reverify | Valid-time alias and inactive room history |
| I100 | E18 | Identity & access → Semua | P | Baseline observation; reverify | Role/unit/direct URL/RPC/export matrix |
