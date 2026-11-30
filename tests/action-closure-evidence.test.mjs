import test from 'node:test'
import assert from 'node:assert/strict'
import {parseClosureEvidence} from '../lib/aureka/action-closure-evidence.ts'
const id='11111111-1111-4111-8111-111111111111'
const complete={action_id:id,status:'terverifikasi',method:'PDCA',sources_total:2,sources_visible:2,sources_inactive:0,sources_unavailable:0,expected_output:true,action_evidence:true,cycle:{plan:true,do:true,study_check:true,act:true},evaluation:{result:'efektif',decision:'ditutup',evaluated_at:'2026-11-29T00:00:00Z',has_evidence:false},closure_review_required:false}
test('verified action must distinguish completeness from source access',()=>{
 assert.deepEqual(parseClosureEvidence(complete,id),complete)
 const incomplete={...complete,sources_visible:1,sources_unavailable:1,closure_review_required:true}
 assert.deepEqual(parseClosureEvidence(incomplete,id),incomplete)
 assert.throws(()=>parseClosureEvidence({...incomplete,closure_review_required:false},id))
 assert.throws(()=>parseClosureEvidence({...complete,sources_visible:0},id))
 assert.throws(()=>parseClosureEvidence(complete,'wrong'))
})
test('unclosed action is not falsely flagged as closed',()=>{
 const active={...complete,status:'berjalan',evaluation:null,cycle:{plan:true,do:false,study_check:false,act:false}}
 assert.equal(parseClosureEvidence(active,id).closure_review_required,false)
})
