import test from 'node:test'
import assert from 'node:assert/strict'
import {parseTransferList,parseTransferSummary} from '../lib/aureka/canonical-transfer.ts'
const row={id:'t',origin:'A',destination:'B',departed_at:'2026-11-29T10:00:00',arrived_at:'2026-11-29T10:15:00',status:'approved',can_review:false,can_withdraw:true,live:true}
test('transfer list validates encounter and time ordering',()=>{const d={record_id:'r',encounter_id:'c',total:1,candidates:[{record_id:'s',room_id:2,name:'B'}],rows:[row]};assert.deepEqual(parseTransferList(d,'r','c'),d);assert.throws(()=>parseTransferList(d,'r','other'));assert.throws(()=>parseTransferList({...d,rows:[{...row,arrived_at:'2026-11-29T09:00:00'}]},'r','c'));assert.throws(()=>parseTransferList({...d,rows:[{...row,status:'pending'}]},'r','c'))})
test('transfer counts do not imply new encounters or unsupported durations',()=>{const d={year:2026,room_id:null,transfers:2,encounters:1,mean_minutes:null,median_minutes:null};assert.deepEqual(parseTransferSummary(d,2026,null),d);assert.throws(()=>parseTransferSummary({...d,encounters:3},2026,null));assert.throws(()=>parseTransferSummary({...d,mean_minutes:2},2026,null))})
