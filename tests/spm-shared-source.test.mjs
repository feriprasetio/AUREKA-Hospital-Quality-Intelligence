import { loadEdgeSpmRollup } from '../supabase/functions/_shared/quality-wasm.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseSpmSharedSource} from '../lib/aureka/spm-source-contract.ts'
import {buildSpmVisitSource,hydrateSpmSource} from '../supabase/functions/aureka-spm-source/spm-shared-source.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('SPM server mirrors canonical calculation and review hydration',()=>{
 for(const name of ['quality-results-engine.ts','indicator-engine.ts','outpatient-logbook.ts'])assert.equal(read('supabase/functions/aureka-spm-source/'+name),read('lib/aureka/'+name))
 const ds=read('lib/aureka/quality-result-dataset.ts')
 const start=ds.indexOf('        const rowById = new Map<string, ResultRecord>()'),end=ds.indexOf('        if (signal.aborted)',start)
 assert.ok(start>=0&&end>start)
 assert.ok(read('supabase/functions/aureka-spm-source/spm-shared-source.ts').includes(ds.slice(start,end)))
 assert.match(read('components/SpmWorkspace.tsx'),/functions\.invoke\('aureka-spm-source'/)
})
test('visite pools eligible data and excludes pending review, validated subset remains separate',async()=>{
 const codes=['14.4','18.4','19.8','20.8','22.7','23.5','24.8','25.12','26.7','27.9','37.6']
 const profiles=codes.map(code=>({id:code,code,room_id:Number(code.split('.')[0]),profile_year:2026,measurement_grain:'patient_episode',schema_json:{measurement_type:'ratio',indicator_direction:'positive',response_capture_mode:'categorical'},options_json:[{label:'Visite Hari Kerja (06.00-14.00)',code:1,numerator:true,denominator:true},{label:'Tidak Visite',code:3,numerator:false,denominator:true}]}))
 const row=(id,status,answer,code)=>({id,room_id:14,status,record_date:'2026-01-01',core_data:{indicator_values:{'14.4':{answer,code}}}})
 const rows=[row('1','validated','Visite Hari Kerja (06.00-14.00)',1),row('2','ready','Tidak Visite',3),row('3','ready','Visite Hari Kerja (06.00-14.00)',1)]
 const hydrated=hydrateSpmSource(profiles,rows,[{record_id:'3',indicator_id:'14.4',review_status:'pending'}])
 const result=buildSpmVisitSource(profiles,hydrated,2026)
 const rollup=await loadEdgeSpmRollup()
 assert.equal(typeof rollup,'function')
 let computed=false
 assert.deepEqual(buildSpmVisitSource(profiles,hydrated,2026,values=>{
  const totals=rollup(values)
  computed=totals instanceof Float64Array
  return totals
 }),result)
 assert.equal(computed,true)
 assert.deepEqual(buildSpmVisitSource(profiles,hydrated,2026,()=>null),result)
 assert.equal(result[0].numerator,1);assert.equal(result[0].denominator,2);assert.equal(result[0].validated_denominator,1);assert.equal(result[0].validated_numerator,1)
 assert.throws(()=>buildSpmVisitSource(profiles.slice(1),rows,2026))
})
test('scope, missing source and contradictory counts fail closed',()=>{
 const v={year:2026,basis:'shared_quality_results_v1',source_statuses:['ready','validated'],record_count:0,profile_count:11,visite:Array.from({length:12},(_,i)=>({month:i+1,numerator:0,denominator:0,validated_numerator:0,validated_denominator:0,ready_records:0,validated_records:0})),falls:Array.from({length:12},(_,i)=>({month:i+1,denominator:0,validated_records:0}))}
 assert.deepEqual(parseSpmSharedSource(v,2026),v);assert.throws(()=>parseSpmSharedSource(v,2025));assert.throws(()=>parseSpmSharedSource({...v,profile_count:10},2026))
 assert.throws(()=>parseSpmSharedSource({...v,visite:v.visite.map((m,i)=>i===0?{...m,validated_denominator:1}:m)},2026))
})
