import test from 'node:test'
import assert from 'node:assert/strict'
import {runPublicSync,syncCandidatePeriods} from '../lib/aureka/public-sync-orchestrator.ts'
const now=new Date('2026-12-01T00:00:00Z')
test('closed source periods sorted, deduplicated and limited; annual candidates independent',()=>{
 assert.deepEqual(syncCandidatePeriods(['2026-09','2026-11','2026-12','2026-10','2026-11','2025-12'],now),{inm:['2026-11','2026-10','2026-09'],safety:['2026','2025'],risk:['2026','2025']})
 assert.throws(()=>syncCandidatePeriods(['2026-13'],now),/Periode/)
})
test('source fallback is safe but rejected write never triggers an older publication',async()=>{
 const writes=[]
 const results=await runPublicSync({
  listPeriods:async()=>['2026-11','2026-10','2026-09'],
  load:async(domain,period)=>{if(domain==='inm'&&period==='2026-11')throw Error('unavailable');if(domain==='safety')throw Error('unavailable');return {valid:true}},
  write:async(domain,period)=>{writes.push([domain,period]);if(domain==='inm')throw Error('reject');return 'review'}
 },new AbortController().signal,now)
 assert.deepEqual(writes,[['inm','2026-10'],['risk','2026']])
 assert.deepEqual(results,[{domain:'inm',period:'2026-10',status:'error'},{domain:'safety',period:null,status:'unavailable'},{domain:'risk',period:'2026',status:'review'}])
})
test('abort prevents write even after source read',async()=>{
 const ctrl=new AbortController()
 let writes=0
 await assert.rejects(runPublicSync({listPeriods:async()=>['2026-11'],load:async()=>{ctrl.abort();return {}},write:async()=>{writes++;return 'published'}},ctrl.signal,now),/dibatalkan/)
 assert.equal(writes,0)
})
