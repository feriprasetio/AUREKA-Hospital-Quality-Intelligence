import test from 'node:test'
import assert from 'node:assert/strict'
import {computeQualityResults} from '../lib/aureka/quality-computation.ts'
import {calculateIndicatorResult,calculateIndicatorResultsForProfiles} from '../lib/aureka/quality-results-engine.ts'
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

test('per-calculation date memo preserves all sources, invalid dates, null scope, status and row ordering',()=>{
 const profiles=[{id:'a',room_id:1,code:'1.1',measurement_grain:'daily_metric',schema_json:{measurement_type:'ratio'},target_operator:'>=',target_value:80},{id:'b',room_id:2,code:'1.1',measurement_grain:'daily_metric'},{id:'all',code:'1.1',measurement_grain:'daily_metric'}]
 const dates=[{record_date:'2026-02-28'}, {record_date:'2026-02-30',core_data:{record_date:'2026-03-01'}}, {core_data:{form_fields:{'Tanggal Audit':'31/12/2026'}}}, {core_data:{admission_at:'2025-12-31'}}, {record_date:'not a date'}, {core_data:{form_data:{'Tanggal Aduan':'2026-04-01'}}}]
 const rows=dates.flatMap((date,i)=>[1,2,null].map(room_id=>({...date,room_id,status:i%2?'ready':'validated',core_data:{...date.core_data,indicator_values:{'1.1':{numerator:i+1,denominator:10}}}})))
 for(const includeReady of [false,true]){
   const expected=profiles.map(p=>calculateIndicatorResult(p,p.room_id==null?rows:rows.filter(row=>Number(row.room_id)===p.room_id),2026,includeReady))
   assert.deepEqual(calculateIndicatorResultsForProfiles(profiles,rows,2026,includeReady),expected)
 }
 const first=calculateIndicatorResultsForProfiles(profiles,rows,2026,true)
 rows[0].record_date='2025-02-28'
 assert.notDeepEqual(calculateIndicatorResultsForProfiles(profiles,rows,2026,true),first)
})
