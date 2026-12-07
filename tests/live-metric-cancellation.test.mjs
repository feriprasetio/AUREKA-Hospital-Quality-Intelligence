import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readAurekaPortfolioSummary, readAurekaQualityRoomReportingStatus, readAurekaProgramList, readAurekaOverdueIncidents } from '../lib/aureka/metric-contracts.ts'

function request(result, signals) {
  return { then(resolve, reject) { return Promise.resolve(result).then(resolve, reject) },
    abortSignal(signal) { signals.push(signal); return this } }
}
test('all shared RPC reads propagate the consumer cancellation signal', async () => {
  const controller = new AbortController()
  const signals = []
  const client = { rpc(name) { return request({data:name==='aureka_quality_room_reporting_status'?[]:null,error:null},signals) } }
  await readAurekaPortfolioSummary(client,2026,7,controller.signal)
  await readAurekaQualityRoomReportingStatus(client,2026,controller.signal)
  await readAurekaProgramList(client,2026,controller.signal)
  assert.deepEqual(signals,[controller.signal,controller.signal,controller.signal])
  assert.equal((await readAurekaQualityRoomReportingStatus(client,2026)).status,'complete')
  assert.equal(signals.length,3)
})
test('incident count query supports cancellation without discarding its unit filter', async () => {
  const signals=[], filters=[]
  const builder=request({count:3,error:null},signals)
  for(const method of ['select','in','lt','eq']) builder[method]=(...args)=>{filters.push([method,...args]);return builder}
  const client={schema:()=>({from:()=>builder})}
  const controller=new AbortController()
  const result=await readAurekaOverdueIncidents(client,{unitName:'Synthetic unit',signal:controller.signal})
  assert.equal(result.data,3)
  assert.deepEqual(signals,[controller.signal])
  assert.ok(filters.some(x=>x[0]==='eq'&&x[1]==='unit_name'&&x[2]==='Synthetic unit'))
})
test('dashboard and analytics cancel requests on scope cleanup and preserve unit scope',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
  const home=read('components/workspace/ActionableDashboard.tsx')
  const dashboard=read('components/governance/InfographicsDashboard.tsx')
  assert.match(home,/controller\.abort\(\)/)
  assert.match(home,/JSON\.stringify\(\[userId,roomId,year,month,revision\]\)/)
  assert.match(home,/p_room:roomId/)
  assert.match(home,/readCachedIndicatorResultDataset\(client,year,roomId,signal/)
  assert.doesNotMatch(home,/readAurekaOverdueIncidents/)
  assert.match(dashboard,/controller\.abort\(\)/)
})
