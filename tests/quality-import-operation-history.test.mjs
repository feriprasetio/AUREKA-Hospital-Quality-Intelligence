import test from 'node:test'
import assert from 'node:assert/strict'
import {parseQualityImportHistory,qualityImportProgress} from '../lib/aureka/quality-import-operation-history.ts'
const row={id:'10000000-0000-0000-0000-000000000001',status:'staging',expected_rows:20,staged_rows:5,created_at:'2026-11-29T00:00:00Z',updated_at:'2026-11-29T00:01:00Z',committed_at:null}
const parse=(rows)=>parseQualityImportHistory({room_id:1,year:2026,rows},1,2026)
test('quality operation history shows confirmed staging and preserves unknown progress',()=>{
 const [r]=parse([{...row,file_name:'private',profile_payload:[1]}])
 assert.equal(qualityImportProgress(r),25)
 assert.equal(Object.hasOwn(r,'file_name'),false)
 assert.equal(qualityImportProgress({...r,staged_rows:null}),null)
 assert.equal(qualityImportProgress({...r,expected_rows:0,staged_rows:0}),null)
 assert.equal(parse([{...row,staged_rows:20}])[0].status,'staging')
})
test('quality operation history rejects scope mismatch, duplicates and inconsistent states',()=>{
 assert.throws(()=>parseQualityImportHistory({room_id:2,year:2026,rows:[row]},1,2026))
 for(const rows of [[row,row],[{...row,staged_rows:21}],[{...row,status:'committed'}],[{...row,status:'validated'}]])assert.throws(()=>parse(rows))
 assert.equal(parse([{...row,status:'committed',staged_rows:20,committed_at:'2026-11-29T00:02:00Z'}])[0].status,'committed')
})
