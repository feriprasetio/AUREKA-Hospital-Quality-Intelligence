import test from 'node:test'
import assert from 'node:assert/strict'
import {finalizeEligibleRecords} from '../lib/aureka/bulk-validation.ts'
const initial={year:2026,room_id:11,total:12,eligible:2,validated:1,states:[{state:'eligible',count:2},{state:'validated',count:1},{state:'record_review_required',count:9}]}
const exact={year:2026,room_id:11,eligible_responses:4,eligible_records:2}
const fresh={...initial,eligible:5,states:[{state:'eligible',count:5},{state:'validated',count:1},{state:'record_review_required',count:6}]}
const io=()=>{const calls=[],events=[];return {calls,events,exactBatch:async limit=>{calls.push(['exact',limit]);return {year:2026,room_id:11,responses_changed:4,records_changed:2,remaining_responses:0,remaining_records:0}},validationPreview:async()=>{calls.push(['preview']);return fresh},validateBatch:async limit=>{calls.push(['validate',limit]);return {year:2026,room_id:11,validated_now:limit,remaining_eligible:0}},shouldStop:()=>false,onProgress:p=>events.push(p)}}
test('finalization reconciles first, refreshes eligibility, and validates using existing guarded RPCs',async()=>{const x=io();assert.deepEqual(await finalizeEligibleRecords(initial,exact,x),{phase:'validate',responses:4,records:5});assert.deepEqual(x.calls,[['exact',2],['preview'],['validate',5]]);assert.equal(x.events.at(-1).records,5)})
test('stop after reconciliation does not validate',async()=>{const x=io();x.shouldStop=()=>x.calls.length>0;assert.equal((await finalizeEligibleRecords(initial,exact,x)).records,0);assert.deepEqual(x.calls,[['exact',2]])})
test('scope mismatch in refreshed preview stops finalization',async()=>{const x=io();x.validationPreview=async()=>({...fresh,room_id:12});await assert.rejects(finalizeEligibleRecords(initial,exact,x));assert.deepEqual(x.calls,[['exact',2]])})
test('zero-progress validation terminates and does not retry indefinitely',async()=>{const x=io();x.validateBatch=async limit=>{x.calls.push(['validate',limit]);return {year:2026,room_id:11,validated_now:0,remaining_eligible:5}};assert.equal((await finalizeEligibleRecords(initial,exact,x)).records,0);assert.deepEqual(x.calls,[['exact',2],['preview'],['validate',5]])})
