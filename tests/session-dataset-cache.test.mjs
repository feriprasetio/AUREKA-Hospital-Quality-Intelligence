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
