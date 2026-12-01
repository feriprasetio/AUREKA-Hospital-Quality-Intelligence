import test from 'node:test'
import assert from 'node:assert/strict'
import {runSafeValidationPipeline} from '../lib/aureka/bulk-validation.ts'
const exact={year:2026,room_id:null,eligible_responses:2,eligible_records:1}
const preview={year:2026,room_id:null,total:3,eligible:1,validated:0,states:[{state:'eligible',count:1},{state:'record_review_required',count:2}]}
test('combined safe pipeline rechecks server eligibility after exact reconciliation',async()=>{
 const order=[]
 const result=await runSafeValidationPipeline({exact,preview,stop:()=>false,
 reconcile:async limit=>{order.push('exact');assert.equal(limit,150);return {year:2026,room_id:null,responses_changed:2,records_changed:1,remaining_responses:0,remaining_records:0}},
 refresh:async()=>{order.push('refresh');return {...preview,eligible:2,states:[{state:'eligible',count:2},{state:'record_review_required',count:1}]}},
 validate:async limit=>{order.push('validate');assert.equal(limit,2);return {year:2026,room_id:null,validated_now:2,remaining_eligible:0}}})
 assert.deepEqual(order,['exact','refresh','validate'])
 assert.deepEqual(result,{responsesChanged:2,recordsValidated:2,stopped:false})
})
test('cancellation and contradictory server counts cannot trigger validation',async()=>{
 const stopped=await runSafeValidationPipeline({exact,preview,stop:()=>true,reconcile:async()=>assert.fail(),refresh:async()=>assert.fail(),validate:async()=>assert.fail()})
 assert.equal(stopped.stopped,true)
 await assert.rejects(runSafeValidationPipeline({exact,preview,stop:()=>false,reconcile:async()=>({year:2026,room_id:null,responses_changed:0,records_changed:0,remaining_responses:0,remaining_records:0}),refresh:async()=>({...preview,eligible:99}),validate:async()=>assert.fail()}),/tidak konsisten/)
})
