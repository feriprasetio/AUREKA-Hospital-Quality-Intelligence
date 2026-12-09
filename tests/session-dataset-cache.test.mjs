import test from 'node:test'
import assert from 'node:assert/strict'
import {SessionDatasetCache} from '../lib/aureka/session-dataset-cache.ts'
const signal=()=>new AbortController().signal
test('completed reads reuse only the same client/session/scope and expire after TTL',async()=>{
 let now=0, token='session-a', calls=0
 const cache=new SessionDatasetCache(90_000,2,()=>now), client={}, other={}
 const read=(c=client,key='2026|1')=>cache.read(c,async()=>token,key,signal(),async()=>++calls)
 assert.equal(await read(),1)
 assert.equal(await read(),1)
 assert.equal(await read(other),2)
 assert.equal(await read(client,'2026|2'),3)
 token='session-b'
 assert.equal(await read(),4)
 now=90_000
 assert.equal(await read(),5)
})
test('aborts, failures and invalidated pending reads never populate cache',async()=>{
 const cache=new SessionDatasetCache(),client={},scope=async()=>'session',c=new AbortController()
 let finish
 const pending=cache.read(client,scope,'a',c.signal,()=>new Promise(r=>{finish=r}))
 await Promise.resolve()
 cache.clear()
 finish(1)
 assert.equal(await pending,1)
 assert.equal(await cache.read(client,scope,'a',signal(),async()=>2),2)
 c.abort()
 await assert.rejects(cache.read(client,scope,'a',c.signal,async()=>3),/dibatalkan/)
 await assert.rejects(cache.read(client,scope,'b',signal(),async()=>{throw Error('network')}),/network/)
 assert.equal(await cache.read(client,scope,'b',signal(),async()=>4),4)
})
test('session switch while reading rejects the old dataset',async()=>{
 const cache=new SessionDatasetCache(),client={}
 let token='a'
 await assert.rejects(cache.read(client,async()=>token,'scope',signal(),async()=>{token='b';return 1}),/Sesi berubah/)
 assert.equal(await cache.read(client,async()=>token,'scope',signal(),async()=>2),2)
})


test('concurrent identical reads issue exactly one request; cancellation is subscriber scoped',async()=>{
 const cache=new SessionDatasetCache(),client={},scope=async()=>'same-session'
 let complete,underlying,calls=0
 const load=signal=>{calls++;underlying=signal;return new Promise(resolve=>{complete=resolve})}
 const a=new AbortController(),b=new AbortController()
 const first=cache.read(client,scope,'same',a.signal,load)
 const second=cache.read(client,scope,'same',b.signal,load)
 await Promise.resolve()
 assert.equal(calls,1)
 a.abort()
 await assert.rejects(first,/dibatalkan/)
 assert.equal(underlying.aborted,false)
 complete({value:7})
 assert.deepEqual(await second,{value:7})
 assert.deepEqual(await cache.read(client,scope,'same',signal(),load),{value:7})
 assert.equal(calls,1)
})
test('last subscriber aborts transport and subsequent request does not join cancelled flight',async()=>{
 const cache=new SessionDatasetCache(),client={},scope=async()=>'session'
 const a=new AbortController();let underlying,calls=0
 const first=cache.read(client,scope,'same',a.signal,s=>{underlying=s;calls++;return new Promise((_,reject)=>s.addEventListener('abort',()=>reject(Error('transport abort')),{once:true}))})
 await Promise.resolve();a.abort()
 await assert.rejects(first,/dibatalkan/)
 assert.equal(underlying.aborted,true)
 assert.equal(await cache.read(client,scope,'same',signal(),async()=>++calls),2)
})
test('simultaneous distinct sessions and scopes never share a pending read',async()=>{
 const cache=new SessionDatasetCache(),client={};let token='a',release
 const first=cache.read(client,async()=>token,'same',signal(),()=>new Promise(r=>{release=r}))
 await Promise.resolve();token='b'
 assert.equal(await cache.read(client,async()=>token,'same',signal(),async()=>2),2)
 release(1)
 await assert.rejects(first,/Sesi berubah/)
})
