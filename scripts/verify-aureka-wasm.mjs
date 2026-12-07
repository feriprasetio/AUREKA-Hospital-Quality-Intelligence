import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createWasmObservationSum,jsObservationSum } from '../public/quality-worker/wasm-observation-sum.js'
const bytes=readFileSync(new URL('../public/quality-worker/aureka_engine.wasm',import.meta.url))
const {instance}=await WebAssembly.instantiate(bytes)
const sum=createWasmObservationSum(instance.exports)
for(const values of [
  [], [0,-0,1.5], Array.from({length:9000},(_,i)=>((i%13)-6)*0.125),
  Array.from({length:6000},(_,i)=>[1e16,1,-1e16][i%3]),
  Array.from({length:4096},(_,i)=>i===2000?NaN:0),
  Array.from({length:3000},(_,i)=>i%2?Infinity:-Infinity),
])assert.ok(Object.is(sum(values),jsObservationSum(values)),'Wasm sum differs from JS')
console.log('Rust Wasm numeric parity verified.')
