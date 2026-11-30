import test from 'node:test'
import assert from 'node:assert/strict'
import {permissionCellStates,permissionChangeAllowed} from '../lib/aureka/permission-matrix-review.ts'
test('unknown and duplicate entries cannot be toggled as an explicit denial',()=>{
 const cells=permissionCellStates([{role_code:'PIC',permission:'a',granted:false},{role_code:'PIC',permission:'b',granted:true},{role_code:'PIC',permission:'b',granted:false}])
 assert.equal(cells.get('PIC|a'),false)
 assert.equal(cells.get('PIC|b'),null)
 assert.equal(cells.get('PIC|c'),undefined)
 assert.equal(permissionChangeAllowed(true,'PIC','a',cells.get('PIC|a'),true),true)
 for(const key of ['b','c'])assert.equal(permissionChangeAllowed(true,'PIC',key,cells.get('PIC|'+key),true),false)
 assert.equal(permissionChangeAllowed(false,'PIC','a',false,true),false)
 assert.equal(permissionChangeAllowed(true,'ADMIN','regulation.approve',false,true),false)
 assert.equal(permissionChangeAllowed(true,'PIC','a',false,false),false)
})
