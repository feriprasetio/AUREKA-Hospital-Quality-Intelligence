import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
import {REALCOST_COST_COMPONENTS,reconcileRealcostEpisodes} from '../lib/aureka/realcost-engine.ts'
import {createWasmRealcostReconciler} from '../lib/aureka/wasm-realcost.ts'
const rows=Array.from({length:4096},(_,i)=>({
  tarif_rs:i%9===0?19:18,tariff_inacbg:12,total_tarif:i%5===0?16:13,tarif_poli_eks:1,
  billing_group_total_tarif_rs:i%7===0?null:18,
  cost_components:Object.fromEntries(REALCOST_COST_COMPONENTS.map(({key},j)=>[key,j===0&&i%4===0?1.125:1])),
  billing_group:i%3===0?{}:Object.fromEntries(REALCOST_COST_COMPONENTS.filter((_,j)=>i%11!==0||j!==0).map(({billingKey},j)=>[billingKey,j===0&&i%8===0?4:1]))
}))
test('Realcost optional acceleration preserves deterministic fallback',()=>{
  const expected=reconcileRealcostEpisodes(rows)
  let called=false
  assert.deepEqual(reconcileRealcostEpisodes(rows,()=>{called=true;throw Error('Wasm unavailable')}),expected)
  assert.equal(called,true)
  assert.deepEqual(reconcileRealcostEpisodes(rows,()=>({component_total_mismatch_count:-1})),expected)
  let smallCalled=false
  assert.deepEqual(reconcileRealcostEpisodes(rows.slice(0,10),()=>{smallCalled=true;throw Error('small batch must stay JS')}),reconcileRealcostEpisodes(rows.slice(0,10)))
  assert.equal(smallCalled,false)
  assert.throws(()=>createWasmRealcostReconciler({}),/Invalid Realcost Wasm ABI/)
})
const asset=new URL('../public/realcost-worker/aureka_engine.wasm',import.meta.url)
test('Realcost Rust and JS agree on missing billing, tolerance and ordered decimal sums',{skip:!existsSync(asset)&&process.env.AUREKA_REQUIRE_WASM!=='1'},async()=>{
  const {instance}=await WebAssembly.instantiate(readFileSync(asset))
  const kernel=createWasmRealcostReconciler(instance.exports)
  let direct
  const actual=reconcileRealcostEpisodes(rows,packed=>{direct=kernel(packed);return direct})
  const expected=reconcileRealcostEpisodes(rows)
  assert.deepEqual(direct,expected,'direct Wasm result must match before fallback')
  assert.deepEqual(actual,expected)
})
