import test from 'node:test'
import assert from 'node:assert/strict'
import {governanceWorkflowReview,workflowActionCandidates} from '../lib/aureka/governance-workflow-review.ts'
const a={id:'action-1',status:'berjalan',improvement_method:'PDCA',cycle_plan:'Plan',cycle_do:'Do',cycle_study_check:'',cycle_act:' ',due_date:null,expected_output:'',evidence_url:null,last_evaluation:null}
test('workflow preflight reports recorded documentation, not completion',()=>{
 const x=governanceWorkflowReview(a);assert.equal(x.method,'PDCA');assert.equal(x.stages[2].label,'Check');assert.equal(x.missing,2);assert.equal(x.hasEvidence,false);assert.equal(x.hasEvaluation,false)
})
test('workflow only offers existing transitions according to current capabilities and status',()=>{
 assert.deepEqual(workflowActionCandidates(a,{manage:false,progress:false,evaluate:true}),[])
 assert.deepEqual(workflowActionCandidates(a,{manage:true,progress:true,evaluate:true}),['edit','progress'])
 assert.deepEqual(workflowActionCandidates({...a,status:'selesai'},{manage:false,progress:false,evaluate:true}),['evaluate'])
 assert.deepEqual(workflowActionCandidates({...a,status:'dibatalkan'},{manage:false,progress:true,evaluate:true}),[])
 assert.deepEqual(workflowActionCandidates({...a,improvement_method:'unknown'},{manage:true,progress:true,evaluate:true}),[])
})
