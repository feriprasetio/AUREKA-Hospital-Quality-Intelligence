import test from 'node:test'
import assert from 'node:assert/strict'
import {parseRealcostImportOperations,importOperationProgress} from '../lib/aureka/realcost-import-operations.ts'
const base={id:'10000000-0000-0000-0000-000000000001',status:'processing',source_rows:10,imported_rows:4,created_at:'2026-11-29T00:00:00Z',completed_at:null}
test('server operation progress is actual saved rows, never a completion claim',()=>{
 const [row]=parseRealcostImportOperations([{...base,source_name:'private.xlsx',failure_note:'private'}])
 assert.equal(importOperationProgress(row),40)
 assert.equal(Object.hasOwn(row,'source_name'),false)
 assert.equal(importOperationProgress({...row,source_rows:0,imported_rows:0}),null)
 assert.equal(parseRealcostImportOperations([{...base,imported_rows:10}])[0].status,'processing')
})
test('malformed, duplicate and contradictory operation metadata fails closed',()=>{
 for(const rows of [[{...base,imported_rows:11}],[base,base],[{...base,status:'completed'}],[{...base,status:'unknown'}],[{...base,created_at:'bad'}]])assert.throws(()=>parseRealcostImportOperations(rows))
 assert.equal(parseRealcostImportOperations([{...base,status:'completed',imported_rows:10,completed_at:'2026-11-29T01:00:00Z'}])[0].status,'completed')
})
