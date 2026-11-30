import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveDashboardRole} from '../lib/aureka/dashboard-role.ts'
test('role priority presentation is deny-by-default and delegates every shortcut to capability guard',()=>{
 const roles=['ADMIN','PMKP','MANAGEMENT','KABID','DIREKTUR','DEWAN_PENGAWAS','PIC','VALIDATOR']
 for(const role of roles){
  const seen=[]
  const result=resolveDashboardRole(role,d=>{seen.push(d);return false})
  assert.ok(seen.length>0)
  assert.deepEqual(result.destinations,[])
  const permitted=resolveDashboardRole(role,d=>d.module==='quality'&&d.section==='quality-overview')
  assert.ok(permitted.destinations.every(d=>d.module==='quality'&&d.section==='quality-overview'))
 }
 assert.equal(resolveDashboardRole('unknown',()=>true),null)
 assert.equal(resolveDashboardRole('toString',()=>true),null)
 assert.equal(resolveDashboardRole(null,()=>true),null)
})
test('role priorities retain distinct existing destinations without granting access',()=>{
 assert.ok(resolveDashboardRole('ADMIN',()=>true).destinations.every(d=>d.module==='settings'))
 assert.ok(resolveDashboardRole('PMKP',()=>true).destinations.some(d=>d.section==='quality-reconciliation'))
 assert.ok(resolveDashboardRole('DIREKTUR',()=>true).destinations.some(d=>d.section==='recommendations'))
 assert.ok(resolveDashboardRole('PIC',()=>true).destinations.some(d=>d.section==='audit-indicators'))
 assert.ok(!resolveDashboardRole('DEWAN_PENGAWAS',()=>true).destinations.some(d=>d.section==='audit-indicators'))
})
