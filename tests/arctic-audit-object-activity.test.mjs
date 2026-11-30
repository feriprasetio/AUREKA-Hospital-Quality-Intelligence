import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveAuditActivity,auditActivityMetadata} from '../lib/aureka/audit-object-activity.ts'
const make=(id,object_type='action',object_id='A',created_at='2026-11-29T01:00:00Z')=>({id,object_type,object_id,created_at,action:'update',actor_role:'PMKP',detail:{private:'never rendered'}})
test('audit timeline matches exact object type and ID from authorized rows only, newest first',()=>{
 const rows=[make(1),make(2,'action','B'),make(3,'risk'),make(4,'action','A','2026-11-29T02:00:00Z')]
 assert.deepEqual(resolveAuditActivity(rows,1).events.map(r=>r.id),[4,1])
 assert.deepEqual(resolveAuditActivity(rows,99).events,[])
 assert.deepEqual(resolveAuditActivity([make(5,'action',null)],5).events,[])
})
test('audit timeline rejects duplicate IDs and invalid events rather than silently comparing',()=>{
 assert.equal(resolveAuditActivity([make(1),make(1)],1).ambiguous,true)
 assert.equal(resolveAuditActivity([make(1),make(2,'action','A','invalid')],1).ambiguous,true)
})
test('comparison contains event metadata only and rejects different objects',()=>{
 const a=make(1),b={...make(2),action:'publish'}
 const diff=auditActivityMetadata(a,b)
 assert.deepEqual(diff.filter(x=>x.changed).map(x=>x.label),['Tindakan tercatat'])
 assert.equal(JSON.stringify(diff).includes('private'),false)
 assert.equal(auditActivityMetadata(a,make(3,'risk')),null)
 assert.equal(auditActivityMetadata(a,a),null)
})

test('malformed anchor is explicitly held while absent anchor remains empty',()=>{
 assert.equal(resolveAuditActivity([make(1,'action','A','invalid')],1).ambiguous,true)
 assert.equal(resolveAuditActivity([make(1,'action',' ')],1).ambiguous,true)
 assert.equal(resolveAuditActivity([make(1)],99).ambiguous,false)
})
