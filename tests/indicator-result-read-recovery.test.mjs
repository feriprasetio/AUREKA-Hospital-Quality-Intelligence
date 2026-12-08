import assert from 'node:assert/strict'
import test from 'node:test'
import { readOperationalIndicatorRecords } from '../lib/aureka/browser-indicator-result-pages.ts'
import { readIndicatorResultDataset } from '../lib/aureka/quality-result-dataset.ts'

const makeId = index => '10000000-0000-4000-8000-' + String(index).padStart(12,'0')
const createdAt = '2026-12-01T01:00:00.123456+00:00'
const profile = { id:'active-profile',room_id:1,code:'I1' }
const record = {
  id:makeId(1),created_at:createdAt,room_id:1,record_date:'2026-12-01',status:'ready',
  indicator_values:{ I1:{ code:1 } },
}
const review = { record_id:record.id,indicator_id:profile.id,review_status:'pending' }
const signal = new AbortController().signal

function mockClient({ rpc, tables = {} }) {
  const requests=[]
  return {
    requests,
    rpc(name,args) {
      requests.push({name,args})
      return {abortSignal:provided=>{assert.equal(provided,signal);return Promise.resolve(rpc(args))}}
    },
    schema(name) {
      assert.equal(name,'aureka_quality')
      return {from(table){
        const request={table,filters:[]}
        requests.push(request)
        const chain={
          abortSignal(provided){
            assert.equal(provided,signal)
            return Promise.resolve({data:tables[table],error:null})
          },
        }
        for(const method of ['select','eq','neq','is','in','order','range','limit','or']){
          chain[method]=(...args)=>{request.filters.push([method,...args]);return chain}
        }
        return chain
      }}
    },
  }
}

test('combined read advances an exact timestamp/UUID cursor without secondary reconciliation requests',async()=>{
  const data=Array.from({length:501},(_,i)=>({...record,id:makeId(i+1),review_rows:[]}))
  const client=mockClient({rpc:args=>({
    data:args.p_after_id?data.slice(500):data.slice(0,500),error:null,
  })})
  const result=await readOperationalIndicatorRecords(client,2026,1,signal)
  assert.equal(result.rows.length,501)
  assert.equal(result.includesReviews,true)
  assert.equal(client.requests.length,2)
  assert.equal(client.requests[1].args.p_after_created_at,createdAt)
  assert.equal(client.requests[1].args.p_after_id,makeId(500))
  assert.equal(client.requests[1].args.p_room,1)
})

test('missing RPC falls back to scoped PostgREST with identical pending review hydration',async()=>{
  const live=mockClient({rpc:()=>({data:[{...record,review_rows:[review]}],error:null}),tables:{indicator_profiles:[profile]}})
  const old=mockClient({rpc:()=>({data:null,error:{code:'PGRST202'}}),tables:{
    indicator_profiles:[profile],quality_records:[record],quality_record_responses:[review],
  }})
  const read=client=>readIndicatorResultDataset(client,2026,1,signal,false,'all',()=>readOperationalIndicatorRecords(client,2026,1,signal))
  const optimized=await read(live)
  assert.equal(optimized.rows[0].core_data.indicator_values.I1.review_status,'pending')
  assert.deepEqual(optimized,await read(old))
  assert.ok(!live.requests.some(r=>r.table==='quality_record_responses'))
  const fallback=old.requests.find(r=>r.table==='quality_records')
  assert.ok(fallback.filters.some(f=>f[0]==='limit'&&f[1]===500))
  assert.ok(fallback.filters.some(f=>f[0]==='eq'&&f[1]==='room_id'&&f[2]===1))
})

test('permission errors never fall back or retry',async()=>{
  const client=mockClient({rpc:()=>({data:null,error:{code:'42501'}})})
  await assert.rejects(readOperationalIndicatorRecords(client,2026,null,signal),{code:'42501'})
  assert.equal(client.requests.length,1)
})

test('a slow page retries the same cursor at a lower size without dropping rows',async()=>{
  const data=Array.from({length:780},(_,i)=>({...record,id:makeId(i+1),review_rows:[]}))
  const client=mockClient({rpc:args=>{
    const start=args.p_after_id?data.findIndex(row=>row.id===args.p_after_id)+1:0
    if(start&&args.p_limit===500)return {data:null,error:{code:'57014'}}
    return {data:data.slice(start,start+args.p_limit),error:null}
  }})
  const result=await readOperationalIndicatorRecords(client,2026,null,signal)
  assert.deepEqual(result.rows,data)
  assert.deepEqual(client.requests.map(({args})=>[args.p_after_id,args.p_limit]),[
    [null,500],[makeId(500),500],[makeId(500),250],[makeId(750),250],
  ])
})

test('persistent timeouts stop at the minimum page without publishing partial results',async()=>{
  const client=mockClient({rpc:()=>({data:null,error:{code:'57014'}})})
  await assert.rejects(readOperationalIndicatorRecords(client,2026,null,signal),{code:'57014'})
  assert.deepEqual(client.requests.map(({args})=>args.p_limit),[500,250,125,62,50])
})
