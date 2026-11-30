import test from 'node:test'
import assert from 'node:assert/strict'
import {parseImportSummaryJobs,importSummaryCsv} from '../lib/aureka/import-summary-jobs.ts'
const row={id:'10000000-0000-0000-0000-000000000001',status:'queued',created_at:'2026-11-29T00:00:00Z',finished_at:null,result:null}
const result={scope:'data_only',sample_limit:50,sample_count:4,staging:1,validated:1,committed:2,cancelled:0,snapshot_at:'2026-11-29T00:01:00Z'}
const parse=rows=>parseImportSummaryJobs({room_id:1,year:2026,rows},1,2026)
test('server job status is independent of client progress',()=>{
 assert.equal(parse([row])[0].status,'queued')
 const done=parse([{...row,status:'completed',finished_at:result.snapshot_at,result:{...result,raw_data:['must not escape']}}])[0]
 assert.equal(done.result.sample_count,4)
 assert.equal(Object.hasOwn(done.result,'raw_data'),false)
 assert.match(importSummaryCsv(done.result,1,2026),/committed,2/)
 assert.equal(parse([{...done,result:null}])[0].result,null)
})
test('rejects wrong scope, duplicate jobs, forged status and inconsistent counts',()=>{
 assert.throws(()=>parseImportSummaryJobs({room_id:2,year:2026,rows:[row]},1,2026))
 for(const rows of [[row,row],[{...row,status:'completed'}],[{...row,status:'queued',result}],[{...row,status:'completed',finished_at:result.snapshot_at,result:{...result,sample_count:5}}]])assert.throws(()=>parse(rows))
})
