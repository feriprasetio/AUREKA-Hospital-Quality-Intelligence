import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
import {previewLogbookEvidence} from '../lib/aureka/bulk-validation.ts'
import {createWasmLogbookPreview} from '../lib/aureka/wasm-logbook.ts'
const ready={status:'ready',archived:false,review_required:false,has_record_date:true,active_room:true,response_pending:false,profile_mismatch:false,source_warning:false,has_response_evidence:true,verified_provider_day:false}
const records=[ready,{...ready,status:'archived'},{...ready,archived:true,status:'validated'},{...ready,status:'validated'},{...ready,status:'draft'},{...ready,review_required:null,has_record_date:false},{...ready,has_record_date:false},{...ready,active_room:false},{...ready,response_pending:true},{...ready,profile_mismatch:true},{...ready,source_warning:true},{...ready,has_response_evidence:false},{...ready,has_response_evidence:false,verified_provider_day:true}]
const input={year:2026,room_id:2,records}
test('technical logbook preview retains precedence and falls back on unavailable acceleration',()=>{
 const expected=previewLogbookEvidence(input)
 assert.equal(expected.total,11)
 assert.equal(expected.eligible,2)
 assert.equal(expected.validated,1)
 assert.equal(expected.states.length,10)
 assert.deepEqual(previewLogbookEvidence(input,()=>{throw Error('Unavailable')}),expected)
 assert.deepEqual(previewLogbookEvidence(input,()=>({...expected,total:0})),expected)
})
const asset=new URL('../public/realcost-worker/aureka_engine.wasm',import.meta.url)
test('Rust logbook preview and JS classify identical scoped facts',{skip:!existsSync(asset)&&process.env.AUREKA_REQUIRE_WASM!=='1'},async()=>{
 const {instance}=await WebAssembly.instantiate(readFileSync(asset))
 const kernel=createWasmLogbookPreview(instance.exports)
 for(const batch of [input,{...input,records:[]},{...input,records:Array.from({length:500},()=>records).flat()}]){
  const direct=kernel(batch)
  assert.deepEqual(direct,previewLogbookEvidence(batch))
  assert.deepEqual(previewLogbookEvidence(batch,kernel),direct)
 }
})
