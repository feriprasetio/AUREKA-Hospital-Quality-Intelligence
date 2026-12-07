import test from 'node:test'
import assert from 'node:assert/strict'
import {enteredQualityRows,isEnteredQualityStatus} from '../lib/aureka/entered-quality-data.ts'
import {calculateIndicatorResult} from '../lib/aureka/quality-results-engine.ts'

test('persisted active logbook rows enter operational results regardless of historic sign-off',()=>{
 const input=['draft','ready','reopened','validated','archived',null,'unknown'].map((status,i)=>Object.freeze({id:String(i),status,core_data:{indicator_values:{}}}))
 const projected=enteredQualityRows(input)
 assert.deepEqual(projected.map(r=>r.id),['0','1','2','3'])
 assert.deepEqual(projected.map(r=>r.status),['ready','ready','ready','validated'])
 assert.deepEqual(input.map(r=>r.status),['draft','ready','reopened','validated','archived',null,'unknown'])
 assert.equal(isEnteredQualityStatus('archived'),false)
 assert.equal(projected.filter(r=>r.status==='validated').length,1)
})
test('acceptance never fabricates observation values or formal validation',()=>{
 const p={room_id:1,code:'1.1',title:'Contoh',measurement_grain:'event'}
 const rows=[{id:'1',room_id:1,status:'draft',record_date:'2026-01-01',core_data:{indicator_values:{}}}]
 const result=calculateIndicatorResult(p,enteredQualityRows(rows),2026,true)
 assert.equal(result.validatedRecords,0)
 assert.equal(result.observations,0)
 assert.equal(result.annualRate,null)
})

import {buildInmRows} from '../lib/aureka/unit-compare.ts'
test('internal export includes entered-only observation months without relabeling formal certification',()=>{
 const result={profile:{room_id:1,code:'1.1',indicator_type:'INM'},continuous:false,monthly:[{month:1,observations:2,validatedRecords:0,numerator:1,denominator:2,rate:50}]}
 assert.equal(buildInmRows([result],2026,()=> 'Unit').length,0)
 const rows=buildInmRows([result],2026,()=> 'Unit','internal')
 assert.equal(rows.length,1)
 assert.equal(rows[0].Capaian,50)
})
