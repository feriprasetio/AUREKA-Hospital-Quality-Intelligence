import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveWorkflowReviewAction,workflowReviewFingerprint} from '../lib/aureka/workflow-review.ts'
const a={id:'a',title:'Synthetic',status:'berjalan',improvement_method:'PDCA',responsible_level:'UNIT',due_date:null,cycle_plan:'Plan',cycle_do:'',cycle_study_check:'',cycle_act:''}
test('workflow selection rejects missing and duplicate IDs',()=>{
 assert.equal(resolveWorkflowReviewAction([a],'a'),a)
 assert.equal(resolveWorkflowReviewAction([a,a],'a'),null)
 assert.equal(resolveWorkflowReviewAction([a],'b'),null)
})
test('workflow review is invalidated by scope, snapshot, content or unsupported status',()=>{
 const fingerprint=workflowReviewFingerprint(a,'unit','1')
 assert.ok(fingerprint)
 assert.notEqual(workflowReviewFingerprint(a,'unit','2'),fingerprint)
 assert.notEqual(workflowReviewFingerprint(a,'other','1'),fingerprint)
 assert.notEqual(workflowReviewFingerprint({...a,cycle_do:'done'},'unit','1'),fingerprint)
 assert.equal(workflowReviewFingerprint({...a,status:'invalid'},'unit','1'),null)
 assert.equal(workflowReviewFingerprint({...a,improvement_method:'unknown'},'unit','1'),null)
})
