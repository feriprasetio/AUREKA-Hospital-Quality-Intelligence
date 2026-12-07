import test from 'node:test'
import assert from 'node:assert/strict'
import {computeQualityResults} from '../lib/aureka/quality-computation.ts'
import {calculateIndicatorResultsForProfiles} from '../lib/aureka/quality-results-engine.ts'
import {enteredQualityRows} from '../lib/aureka/entered-quality-data.ts'
const profiles=[{id:'p1',room_id:1,code:'1.1',title:'Synthetic',measurement_grain:'event'},{id:'p2',room_id:2,code:'1.1',title:'Synthetic',measurement_grain:'event'}]
const rows=['draft','ready','validated','reopened','archived'].map((status,i)=>({id:String(i),room_id:1,record_date:'2026-01-01',status,core_data:{indicator_values:{'1.1':{answer:'Ya',code:1}}}}))
test('worker computation retains canonical internal and formal results, including room isolation',()=>{
 const result=computeQualityResults({profiles,rows,year:2026,formal:true})
 assert.deepEqual(result.operational,calculateIndicatorResultsForProfiles(profiles,enteredQualityRows(rows),2026,true))
 assert.deepEqual(result.formal,calculateIndicatorResultsForProfiles(profiles,rows,2026,false))
 assert.deepEqual(computeQualityResults({profiles,rows,year:2026,formal:false}).formal,[])
 assert.equal(result.operational[1].observations,0)
})
