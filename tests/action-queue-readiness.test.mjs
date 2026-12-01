import test from 'node:test'
import assert from 'node:assert/strict'
import {missingPicAction,readyActionCounts} from '../lib/aureka/actionable-dashboard.ts'
test('missing PIC is unknown when there is no assigned PIC or coverage is incomplete',()=>{
 assert.equal(missingPicAction(true,{total:0,missing:0}),null)
 assert.equal(missingPicAction(false,{total:2,missing:1}),null)
 assert.equal(missingPicAction(true,{total:2,missing:0}),0)
 assert.equal(missingPicAction(true,{total:2,missing:1}),1)
})
test('ready is not eligible; conflicted records and draft are distinct',()=>{
 const states=[{state:'eligible',count:4},{state:'record_review_required',count:12},{state:'profile_mismatch',count:2},{state:'response_pending',count:1},{state:'not_ready',count:3},{state:'validated',count:5}]
 assert.deepEqual(readyActionCounts(19,{eligible:4,states}),{eligible:4,blocked:15})
 assert.deepEqual(readyActionCounts(20,{eligible:4,states}),{eligible:null,blocked:null})
 assert.deepEqual(readyActionCounts(19,null),{eligible:null,blocked:null})
})
