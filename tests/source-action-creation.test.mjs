import test from 'node:test'
import assert from 'node:assert/strict'
import {parseLinkedSource,parseSourceActionReceipt,newSourceAction,sourceActionPayload} from '../lib/aureka/source-action-creation.ts'
const id='11111111-1111-4111-8111-111111111111'
const source={source_kind:'meeting',source_id:id,limit:100,actions:[],source_room_id:12,source_status:'active',can_create:true}
test('source scope must match and unit must be valid',()=>{
 const s=parseLinkedSource(source,'meeting',id)
 assert.throws(()=>parseLinkedSource(source,'risk',id))
 assert.throws(()=>parseLinkedSource({...source,source_room_id:0},'meeting',id))
 const draft={...newSourceAction(),title:'Tindak lanjut rapat',expected_output:'Dokumen hasil',cycle_plan:'Rencana',cycle_do:'Pelaksanaan',cycle_study_check:'Evaluasi',cycle_act:'Tindak lanjut',due_date:'2026-12-31',responsible_level:'UNIT'}
 assert.equal(sourceActionPayload(draft,s).assigned_room_id,12)
 assert.throws(()=>sourceActionPayload(draft,{...s,source_room_id:null}))
 assert.throws(()=>sourceActionPayload({...draft,cycle_act:''},s))
 assert.throws(()=>sourceActionPayload({...draft,due_date:'2026-02-30'},s))
 assert.throws(()=>sourceActionPayload(draft,{...s,can_create:false}))
})
test('receipt binds exact source and id',()=>{
 assert.equal(parseSourceActionReceipt({source_kind:'meeting',source_id:id,action_id:id,replayed:true},'meeting',id),id)
 assert.throws(()=>parseSourceActionReceipt({source_kind:'meeting',source_id:id,action_id:id,replayed:true},'risk',id))
})
