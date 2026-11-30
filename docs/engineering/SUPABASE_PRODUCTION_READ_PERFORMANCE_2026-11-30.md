# Production read-performance audit — 2026-11-30

## Evidence and scope
Project AUREKA, PostgreSQL 17. Pre-change logs (last 24 hours): 66 PostgreSQL statement timeout events, concentrated on quality_records (32), secure infographics (23), patient analytics (5), other endpoints (6). 62 corresponding PostgREST timeout events are not added to the PostgreSQL total. 40 access denials on obsolete username-to-email RPC; grants deliberately remain service-role only. Current frontend uses active aureka-username-auth Edge Function. No user records or credentials in this report.

## Applied migrations
- 20261130084729 quality_read_scope_and_cursor_performance
- 20261130085023 infographics_single_scan_aggregate
- 20261130085050 cover_confirmed_foreign_keys
- 20261130085156 patient_analytics_reuse_scoped_diagnosis_projection
- 20261130085415 patient_analytics_bounded_work_mem
- 20261130085453 patient_analytics_restore_default_work_mem
The two aggregate rewrites were tested transactionally against original production results before commit. Their replay files contain the identical function DDL, excluding the live-profile-dependent temporary regression harness so clean databases are not forced to contain a production user. The access-scope function compares exact authorized room sets against the unchanged predicate across existing profiles and a nonexistent identity. All changes retain existing grants and RLS. No source data or policy relaxation.

## SQL EXPLAIN ANALYZE (Admin session context; single-query samples, not p95)
| Query | Before ms | After ms |
|---|---:|---:|
| 100 newest patient episodes | 3665.560 | 45.178 |
| 500 active quality records | 560.836 | 27.154 |
| Count active quality records | 209.951 | 121.138 |
| Hospital infographics 2026 | 2192.364 | 235.198 |
| Patient analytics 2026 | 9564.689 | 5824.561 |

Patient RPC work_mem experiment was reverted after variable results (18.79 s on the post-change measurement); do not interpret 8 MB trial as a sustained improvement. Patient analytics still exceeds target. Foreign-key advisor: 26 findings resolved; unused indexes and multiple permissive policies not automatically removed. Remaining live user / browser latency, concurrency testing, endpoint error rates after deployment and full migration-history drift require separate verification. Historic pg_stat_statements counts not reset. No blanket timeout increases.

## Rollback
Forward corrective migration if needed: restore the prior exact function definitions from migration history; drop only the two newly added read indexes if confirmed harmful, and reconsider individual foreign-key indexes using workload evidence. Never reset or replay the production database wholesale.

## Case-mix follow-up
- 20261130085745 case_mix_set_based_authorization
- 20261130085945 historical_candidate_compact_json_projection
- 20261130090206 case_mix_targeted_verified_evidence
- 20261130090329 case_mix_reuse_diagnosis_projection
Case mix originally exceeded a 25 s diagnostic limit. Set-based room authorization replaced per-record checks with validated room foreign-key coverage (no orphan/null rooms). Candidate view retains security_invoker and postgres-only grant; exact row hash parity verified in production. Scoped episode evidence keeps duplicate-key verification across all relevant patients' nonarchived records across rooms and years; full aggregate JSON equality verified after each rewrite. Final diagnosis projection reuses scoped records; full aggregate JSON equality verified. Last measured case-mix SQL 10,354.599 ms (still exceeds 8 s normal API timeout), patient analytics 3,056.238 ms. Other single SQL samples: month counts 502.031 ms, reporting 407.027 ms, operational signals 236.649 ms, NARA clinical summary 7,638.892 ms, NARA coding review 2,689.289 ms. The last two are still optimization candidates. No new persistent cache, no relaxed privacy thresholds, no increased API timeout. The remaining full-scope latency is not certified resolved.

## Indexed episode keys
- 20261130090652 verified_episode_candidate_key_index
- 20261130090727 case_mix_indexed_evidence_keys
Production aggregate parity passed. Index scan verified on 2,851 evidence keys (929.941 ms diagnostic query); full Case Mix still exceeded 8 s API limit on the subsequent test. No completion claim for this endpoint. Other 8 s-limit samples: patient analytics 7,188.159 ms; infographics 2,521.096 ms. Performance varies with workload.
