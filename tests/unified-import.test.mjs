import test from 'node:test'
import assert from 'node:assert/strict'
import {assertWorkbookBytes,parseAtomicImportReceipt} from '../lib/aureka/unified-import.ts'
test('workbook preflight rejects renamed non-ZIP inputs',()=>{
 assert.throws(()=>assertWorkbookBytes(Uint8Array.of(1,2,3,4).buffer),/bukan workbook/)
 assert.throws(()=>assertWorkbookBytes(new ArrayBuffer(0)),/bukan workbook/)
 const bytes=Uint8Array.of(80,75,3,4,0,0).buffer
 assert.equal(assertWorkbookBytes(bytes),bytes)
})
test('atomic import receipt is verified against preview total',()=>{
 const r={batch_id:'00000000-0000-4000-8000-000000000001',written:5,inserted:2,updated:1,unchanged:2,replayed:false}
 assert.deepEqual(parseAtomicImportReceipt(r,5),r)
 assert.throws(()=>parseAtomicImportReceipt({...r,updated:0},5),/tidak sesuai/)
 assert.throws(()=>parseAtomicImportReceipt(r,6),/tidak sesuai/)
 assert.throws(()=>parseAtomicImportReceipt(null,5),/bukti commit/)
})
