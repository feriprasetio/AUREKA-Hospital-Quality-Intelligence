import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseBulkValidationPreview,parseBulkValidationBatch,parseExactPreview,parseExactBatch} from '../lib/aureka/bulk-validation.ts'
const p={year:2026,room_id:null,total:10,eligible:4,validated:2,states:[{state:'eligible',count:4},{state:'validated',count:2},{state:'record_review_required',count:4}]}
test('bulk validation preview is reconciled and scoped',()=>{assert.equal(parseBulkValidationPreview(p,2026,null).eligible,4);assert.throws(()=>parseBulkValidationPreview(p,2026,14));assert.throws(()=>parseBulkValidationPreview({...p,eligible:10},2026,null));assert.throws(()=>parseBulkValidationPreview({...p,states:[...p.states,{state:'fake',count:0}]},2026,null))})
test('bulk validation batch never reports more records than requested',()=>{assert.deepEqual(parseBulkValidationBatch({year:2026,room_id:11,validated_now:2,remaining_eligible:0},2026,11,2),{validatedNow:2,remainingEligible:0});assert.throws(()=>parseBulkValidationBatch({year:2026,room_id:11,validated_now:3,remaining_eligible:0},2026,11,2))})
test('bulk validation database requires genuine admin and official review RPC',()=>{const s=readFileSync(new URL('../supabase/migrations/20261128221230_aureka_superadmin_guarded_bulk_record_validation.sql',import.meta.url),'utf8');assert.match(s,/auth.uid\(\) is null/);assert.match(s,/is_superadmin/);assert.match(s,/password_rotation_complete/);assert.match(s,/aureka_validator_review_quality_record\(v_id,'validated'/);assert.match(s,/for update of r skip locked/);assert.match(s,/profile_mismatch/);assert.match(s,/record_review_required/);assert.doesNotMatch(s,/set_config\(/)})

test('exact response reconciliation preserves record and response grain',()=>{
 assert.equal(parseExactPreview({year:2026,room_id:null,eligible_responses:10,eligible_records:4},2026,null).eligible_records,4)
 assert.throws(()=>parseExactPreview({year:2026,room_id:null,eligible_responses:2,eligible_records:4},2026,null))
 const x={year:2026,room_id:null,responses_changed:5,records_changed:2,remaining_responses:5,remaining_records:3}
 assert.equal(parseExactBatch(x,2026,null,2).responses_changed,5)
 assert.throws(()=>parseExactBatch(x,2026,null,1))
})
test('exact reconciliation retains source provenance and does not validate records',()=>{
 const s=readFileSync(new URL('../supabase/migrations/20261128222425_aureka_superadmin_exact_response_reconciliation.sql',import.meta.url),'utf8')
 assert.match(s,/original_source_code/)
 assert.match(s,/quality_reconciliation_audit/)
 assert.match(s,/for update of rr skip locked/)
 assert.match(s,/m\.n=1/)
 assert.doesNotMatch(s,/set status='validated'/)
})
