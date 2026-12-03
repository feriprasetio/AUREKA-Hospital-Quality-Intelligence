import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readBoundedJsonObject } from '../supabase/functions/aureka-username-auth/bounded-json.ts'
const encoder = new TextEncoder()
const request = (body,headers={}) => new Request('https://example.invalid/',{method:'POST',body,headers,...(typeof body==='object'?{duplex:'half'}:{})})
test('bounded JSON accepts a valid object and exact UTF-8 byte limit',async()=>{
  const body=JSON.stringify({message:'é'})
  assert.deepEqual(await readBoundedJsonObject(request(body),encoder.encode(body).length),{ok:true,value:{message:'é'}})
  assert.deepEqual(await readBoundedJsonObject(request(body),encoder.encode(body).length-1),{ok:false,status:413})
})
test('invalid JSON and non-object values fail closed',async()=>{
  for(const body of ['null','[]','42','"text"','{','']) assert.deepEqual(await readBoundedJsonObject(request(body),64),{ok:false,status:400})
})
test('streamed body is rejected and cancelled without relying on Content-Length',async()=>{
  let cancelled=false
  const body=new ReadableStream({start(controller){controller.enqueue(encoder.encode('{"a":"'));controller.enqueue(encoder.encode('x'.repeat(32)))},cancel(){cancelled=true}})
  assert.deepEqual(await readBoundedJsonObject(request(body,{'content-length':'1'}),16),{ok:false,status:413})
  assert.equal(cancelled,true)
  assert.deepEqual(await readBoundedJsonObject(request('{}',{'content-length':'999'}),16),{ok:false,status:413})
})
test('invalid UTF-8 fails closed',async()=>{
  const body=new Uint8Array([123,34,97,34,58,34,255,34,125])
  assert.deepEqual(await readBoundedJsonObject(request(body),64),{ok:false,status:400})
})
test('all deployed request readers share the same contract',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
  const canonical=read('supabase/functions/aureka-username-auth/bounded-json.ts')
  for(const slug of ["aureka-username-auth","aureka-admin-reset-unit-password","aureka-document-ingest","aureka-tanya","aureka-inm-calculate","aureka-spm-source"]){
    const path='supabase/functions/'+slug+'/'
    assert.equal(read(path+'bounded-json.ts'),canonical)
    assert.match(read(path+'index.ts'),/await readBoundedJsonObject\(req,/)
    assert.doesNotMatch(read(path+'index.ts'),/await req\.(?:json|text)\(/)
  }
  const admin=read('supabase/functions/aureka-admin-reset-unit-password/index.ts')
  assert.match(admin,/typeof overLimit !== "boolean"\) return reply\(503/)
  assert.doesNotMatch(admin,/authUpdateError\.message/)
})
