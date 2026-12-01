import test from 'node:test'
import assert from 'node:assert/strict'
import {finalizeEligibleRecords} from '../lib/aureka/bulk-validation.ts'

test('combined validation rejects a reconciliation preview from another unit before any write',async()=>{
 const preview={year:2026,room_id:null,total:1,eligible:1,validated:0,states:[{state:'eligible',count:1}]}
 const exact={year:2026,room_id:1,eligible_responses:1,eligible_records:1}
 const fail=()=>assert.fail('The mismatched preview must not start the pipeline.')
 await assert.rejects(finalizeEligibleRecords(preview,exact,{
  shouldStop:()=>false,exactBatch:fail,validationPreview:fail,validateBatch:fail,onProgress:fail,
 }),/tidak sesuai sumber/)
})
