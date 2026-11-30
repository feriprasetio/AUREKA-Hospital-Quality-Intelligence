import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(f)=>readFileSync(new URL('../supabase/migrations/'+f,import.meta.url),'utf8')
test('read indexes match chronological and cursor paths without policy relaxation',()=>{
 const sql=read('20261130084729_quality_read_scope_and_cursor_performance.sql')
 assert.match(sql,/quality_records_grain_created_cursor_idx/)
 assert.match(sql,/quality_records_year_id_active_cover_idx/)
 assert.match(sql,/Room authorization regression/)
 assert.doesNotMatch(sql,/DISABLE ROW LEVEL SECURITY|GRANT\s+EXECUTE/i)
})
test('aggregate rewrites preserve scoped sources and diagnosis exclusions',()=>{
 const a=read('20261130085023_infographics_single_scan_aggregate.sql')
 const b=read('20261130085156_patient_analytics_reuse_scoped_diagnosis_projection.sql')
 assert.match(a,/counts as materialized/i)
 assert.match(a,/Akses infografis dibatasi/)
 assert.match(b,/q\.room_id = any\(a\.room_ids\)/)
 assert.match(b,/quality\.read\.aggregate/)
 assert.match(b,/expanded_docs as materialized/)
 assert.match(b,/p\.patient_id=d\.patient_index_id/)
 assert.match(b,/having count\(distinct id\)>=5/i)
})
test('work memory experiment is explicitly reversed',()=>{
 assert.match(read('20261130085415_patient_analytics_bounded_work_mem.sql'),/SET work_mem TO '8MB'/)
 assert.match(read('20261130085453_patient_analytics_restore_default_work_mem.sql'),/RESET work_mem/)
})

test('case-mix evidence preserves cross-scope duplicate detection and disclosure thresholds',()=>{
 const v=read('20261130085945_historical_candidate_compact_json_projection.sql')
 const s=read('20261130090329_case_mix_reuse_diagnosis_projection.sql')
 assert.match(v,/security_invoker=true/)
 assert.match(s,/quality_read_room_ids/)
 assert.match(s,/join relevant_patients/)
 assert.match(s,/having count\(\*\)=1/)
 assert.match(s,/closed_n>=5/)
 assert.match(s,/expanded_docs as materialized/)
 assert.match(s,/q\.status<>'archived'/)
})
