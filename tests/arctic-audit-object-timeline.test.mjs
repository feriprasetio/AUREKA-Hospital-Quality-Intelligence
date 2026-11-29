import test from 'node:test'
import assert from 'node:assert/strict'
import {auditObjectRef,resolveAuditObjectTimeline,compareRecordedAuditEvents} from '../lib/aureka/audit-object-timeline.ts'
const base={id:1,actor_name:'Synthetic',actor_role:'PMKP',action:'create',object_type:'action',object_id:'opaque-a',detail:{private:'not compared'},created_at:'2026-11-29T01:00:00Z'}
test('timeline matches exact type and identifier, sorts without mutating input',()=>{
 const newer={...base,id:2,action:'update',created_at:'2026-11-29T02:00:00Z'}
 const rows=[base,{...newer,id:3,object_type:'recommendation'},{...newer,id:4,object_id:'opaque-ab'},newer]
 assert.deepEqual(resolveAuditObjectTimeline(rows,auditObjectRef(base)).rows.map(r=>r.id),[2,1])
 assert.equal(rows[0].id,1)
 assert.equal(auditObjectRef({...base,object_id:null}),null)
 assert.equal(auditObjectRef({...base,object_id:' '}),null)
})
test('invalid duplicate identity or timestamp fails closed; comparison does not infer versions',()=>{
 assert.equal(resolveAuditObjectTimeline([base,base],auditObjectRef(base)).invalid,true)
 assert.equal(resolveAuditObjectTimeline([{...base,created_at:'invalid'}],auditObjectRef(base)).invalid,true)
 assert.equal(compareRecordedAuditEvents(base,{...base,id:2,object_id:'other'}),null)
 assert.equal(compareRecordedAuditEvents(base,base),null)
 const diff=compareRecordedAuditEvents(base,{...base,id:2,action:'update'})
 assert.deepEqual(diff.filter(r=>r.changed).map(r=>r.label),['Tindakan'])
 assert.equal(JSON.stringify(diff).includes('private'),false)
 assert.equal(JSON.stringify(diff).includes('Synthetic'),false)
})
