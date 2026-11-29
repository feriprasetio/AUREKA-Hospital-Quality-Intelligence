import test from 'node:test'
import assert from 'node:assert/strict'
import {parseRealcostCanonicalCoverage as parse} from '../lib/aureka/realcost-canonical-coverage.ts'
const base={import_id:'i',basis:'approved_encounter_exact_candidate_v1',episodes:3,states:[{state:'unique_approved_encounter_candidate',count:1},{state:'ambiguous',count:2}]}
test('canonical cost coverage reconciles totals and refuses wrong import',()=>{
 assert.deepEqual(parse(base,'i'),base)
 assert.throws(()=>parse(base,'other'))
 for(const x of [{episodes:4},{states:[...base.states,base.states[0]]},{states:[{state:'verified',count:3}]},{states:[{state:'ambiguous',count:-1}]}])assert.throws(()=>parse({...base,...x},'i'))
})
test('empty completed batch is a valid no-data state',()=>assert.equal(parse({...base,episodes:0,states:[]},'i').episodes,0))
