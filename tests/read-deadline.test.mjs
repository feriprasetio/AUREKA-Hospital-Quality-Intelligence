import test from 'node:test'
import assert from 'node:assert/strict'
import {readWithDeadline,ReadDeadlineError} from '../lib/ui/read-deadline.ts'

test('successful and failed read results preserve original outcome',async()=>{
 assert.equal(await readWithDeadline(async()=>42,undefined,1000),42)
 const error=new Error('read failed')
 await assert.rejects(readWithDeadline(async()=>{throw error},undefined,1000),e=>e===error)
})
test('hung read resolves UI failure even if transport ignores abort',async()=>{
 let signal
 await assert.rejects(readWithDeadline(s=>{signal=s;return new Promise(()=>{})},undefined,10),ReadDeadlineError)
 assert.equal(signal.aborted,true)
})
test('superseded read is cancelled and cannot publish late success',async()=>{
 const parent=new AbortController()
 let finish
 const read=readWithDeadline(()=>new Promise(resolve=>{finish=resolve}),parent.signal,1000)
 await Promise.resolve()
 parent.abort()
 await assert.rejects(read,/dibatalkan/)
 finish('late')
})
test('pre-aborted read never starts transport',async()=>{
 const parent=new AbortController()
 parent.abort()
 let invoked=false
 await assert.rejects(readWithDeadline(async()=>{invoked=true},parent.signal),/dibatalkan/)
 assert.equal(invoked,false)
})


test('JSON read keeps the abort signal live through body consumption and aborts on deadline',async()=>{
 const {readJsonWithDeadline}=await import('../lib/ui/read-deadline.ts')
 let receivedSignal
 const value=await readJsonWithDeadline(async signal=>{
  receivedSignal=signal
  return {ok:true,json:async()=>{await Promise.resolve();assert.equal(signal.aborted,false);return {ok:true}}}
 },undefined,1000)
 assert.deepEqual(value,{ok:true})
 assert.equal(receivedSignal.aborted,true)
 await assert.rejects(readJsonWithDeadline(async()=>({ok:true,json:()=>new Promise(()=>{})}),undefined,10),/melebihi batas waktu/)
 await assert.rejects(readJsonWithDeadline(async()=>({ok:false}),undefined,1000),/belum tersedia/)
})
