import test from 'node:test'
import assert from 'node:assert/strict'
import {parseEncounterReview,validEncounterReference,assertEncounterMutation} from '../lib/aureka/canonical-encounter.ts'
const id='11111111-1111-4111-8111-111111111111'
const base={record_id:id,source_state:'repeated_key',admission_day:'2026-01-01',discharge_day:'2026-01-03',eligible:true,status:'unlinked',canonical_id:null,can_propose:true,can_review:false,can_reject:false,can_withdraw:false}
test('only live approved links expose canonical ID',()=>{
 assert.deepEqual(parseEncounterReview(base,id),base)
 assert.throws(()=>parseEncounterReview({...base,canonical_id:id},id))
 assert.throws(()=>parseEncounterReview({...base,status:'approved',can_propose:false},id))
 assert.throws(()=>parseEncounterReview({...base,status:'stale',canonical_id:id,can_propose:false},id))
 assert.equal(parseEncounterReview({...base,status:'approved',canonical_id:id,can_propose:false,can_withdraw:true},id).canonical_id,id)
})
test('reject invalid scope and false eligibility',()=>{
 assert.throws(()=>parseEncounterReview(base,'22222222-2222-4222-8222-222222222222'))
 assert.throws(()=>parseEncounterReview({...base,admission_day:'2026-02-30'},id))
 assert.throws(()=>parseEncounterReview({...base,eligible:false},id))
 assert.throws(()=>parseEncounterReview({...base,status:'pending',can_review:true},id))
})
test('reference and mutation contract',()=>{
 assert.equal(validEncounterReference(' SIMRS-2026/0001 '),true)
 assert.equal(validEncounterReference('name with spaces'),false)
 assert.throws(()=>assertEncounterMutation({record_id:id,status:'pending'},id,'approved'))
 assert.doesNotThrow(()=>assertEncounterMutation({record_id:id,status:'approved'},id,'approved'))
})
