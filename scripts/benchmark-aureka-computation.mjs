// Deterministic, synthetic-only performance evidence. No Supabase, user data,
// credentials, timing-based CI failures or hardware-independent speed claims.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {readFileSync,existsSync} from 'node:fs'
import {calculateIndicatorResult,calculateIndicatorResultsForProfiles} from '../lib/aureka/quality-results-engine.ts'
import {analyzeRealcostEpisodes,reconcileRealcostEpisodes,REALCOST_COST_COMPONENTS} from '../lib/aureka/realcost-engine.ts'
import {createWasmObservationSum,jsObservationSum} from '../lib/aureka/wasm-observation-sum.ts'
const measure=fn=>{
  fn()
  const samples=[]
  for(let i=0;i<5;i++){const t=performance.now();fn();samples.push(performance.now()-t)}
  return Number(samples.sort((a,b)=>a-b)[2].toFixed(3))
}
const profiles=Array.from({length:189},(_,i)=>({id:'p'+i,room_id:1+(i%38),code:'p'+Math.floor(i/38),measurement_grain:'daily_metric',schema_json:{measurement_type:'ratio'},target_operator:'>=',target_value:80}))
const rows=Array.from({length:25000},(_,i)=>({room_id:1+i%38,record_date:i%4===0?null:'2026-01-'+String(i%28+1).padStart(2,'0'),status:i%3?'validated':'ready',core_data:{record_date:'2026-02-01',indicator_values:Object.fromEntries(Array.from({length:5},(_,k)=>['p'+k,{numerator:i%11,denominator:10}]))}}))
const grouped=new Map()
for(const row of rows){if(!grouped.has(row.room_id))grouped.set(row.room_id,[]);grouped.get(row.room_id).push(row)}
const prior=()=>profiles.map(p=>calculateIndicatorResult(p,grouped.get(p.room_id),2026,true))
const optimized=()=>calculateIndicatorResultsForProfiles(profiles,rows,2026,true)
assert.deepEqual(optimized(),prior())
const quality={profiles:profiles.length,rows:rows.length,prior_ms:measure(prior),memoized_ms:measure(optimized)}
const costs=Object.fromEntries(REALCOST_COST_COMPONENTS.map(x=>[x.key,100]))
const billing=Object.fromEntries(REALCOST_COST_COMPONENTS.map(x=>[x.billingKey,100]))
const episodes=Array.from({length:25000},(_,i)=>({id:String(i),source_row:i+2,episode_key_hash:'synthetic-'+i,admission_date:'2026-01-01',discharge_date:'2026-01-03',class_code:String(i%3),inacbg_code:'SYN-'+i%100,inacbg_description:'Synthetic',tariff_inacbg:1500,tarif_rs:1800+i%3,total_tarif:1500,tarif_poli_eks:0,los:i%60,icu_indicator:false,icu_los:0,vent_hour:0,discharge_status:'1',diagnosis_codes:['SYN'],procedure_codes:['SYN'],cost_components:costs,billing_group:billing,billing_group_total_tarif_rs:1800}))
assert.deepEqual(reconcileRealcostEpisodes(episodes),analyzeRealcostEpisodes(episodes).reconciliation)
const realcost={episodes:episodes.length,full_dashboard_ms:measure(()=>analyzeRealcostEpisodes(episodes)),reconciliation_only_ms:measure(()=>reconcileRealcostEpisodes(episodes))}
const wasmPath=new URL('../public/quality-worker/aureka_engine.wasm',import.meta.url)
let numeric={available:false}
if(existsSync(wasmPath)){
 const {instance}=await WebAssembly.instantiate(readFileSync(wasmPath))
 const sum=createWasmObservationSum(instance.exports)
 const values=Array.from({length:25000},(_,i)=>(i%73-36)*0.125)
 assert.ok(Object.is(sum(values),jsObservationSum(values)))
 const repeat=f=>()=>{for(let i=0;i<200;i++)f(values)}
 numeric={available:true,values:values.length,repetitions:200,js_ms:measure(repeat(jsObservationSum)),wasm_with_copy_ms:measure(repeat(sum))}
}
console.log('AUREKA synthetic computation benchmark: '+JSON.stringify({quality,realcost,numeric}))
