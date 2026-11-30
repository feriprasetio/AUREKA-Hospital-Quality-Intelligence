import test from 'node:test'
import assert from 'node:assert/strict'
import {parseEncounterReview,validEncounterReference,assertEncounterMutation,parseEncounterCoverage} from '../lib/aureka/canonical-encounter.ts'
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

test('coverage distinguishes source records and unique approved encounters',()=>{
 const v={year:2026,room_id:14,basis:'source_records_and_approved_links_v1',records:20,ready_technical:10,validated_technical:5,pending_live:1,approved_records:4,canonical_encounters:2,stale_links:1,pathway_links:6,clinical_review_links:2,consultation_links:0}
 assert.deepEqual(parseEncounterCoverage(v,2026,14),v)
 assert.throws(()=>parseEncounterCoverage(v,2026,null))
 assert.throws(()=>parseEncounterCoverage({...v,canonical_encounters:5},2026,14))
 assert.throws(()=>parseEncounterCoverage({...v,approved_records:0,canonical_encounters:0},2026,14))
})
