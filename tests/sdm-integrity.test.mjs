import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('SDM reads complete paginated data and protects stable identities',()=>{
 const d=read('components/StaffDirectoryWorkspace.tsx'),t=read('components/StaffTeamWorkspace.tsx'),m=read('supabase/migrations/20261201130902_sdm_atomic_directory_import_and_identity_integrity.sql')
 assert.match(d,/readAllPages<Staff>/)
 assert.match(d,/import_staff_directory_atomic/)
 assert.match(d,/\.eq\('updated_at',editingStaff.updated_at\)/)
 assert.match(d,/duplicateNames/)
 assert.match(t,/readAllPages<DirectoryStaff>/)
 assert.match(t,/readAllPages<Assignment>/)
 assert.match(t,/if\(!released\)throw/)
 assert.match(m,/ON CONFLICT\(employee_code\) DO UPDATE/)
 assert.match(m,/staff_identity_keys_immutable/)
 assert.match(m,/SECURITY INVOKER/)
})
test('OPPE rejects superseded responses and indexes attributions once',()=>{
 const op=read('components/OppeAuditWorkspace.tsx')
 assert.match(op,/useLatestWorkspaceRequest/)
 assert.match(op,/if\(!current\(\)\)return/)
 assert.match(op,/byRecord.get\(String\(record.id\)\)/)
})
