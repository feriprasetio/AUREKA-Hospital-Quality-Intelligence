import test from 'node:test'
import assert from 'node:assert/strict'
import {parseIncidentImprovementTrace as parse} from '../lib/aureka/incident-improvement-trace.ts'
const base={incident_id:'i',basis:'explicit_incident_improvement_trace_v1',status:'submitted',investigations:1,investigations_closed:0,reactive_fmea:2,risks:1,mitigation_plans:2,actions:3,actions_evaluated:2,actions_verified_effective:1,similar_reports:{window_days:90,observed_days:10,window_complete:false,similar_reports:1}}
test('valid trace and incomplete window',()=>assert.deepEqual(parse(base,'i'),base))
test('rejects identity, counts and recurrence contradictions',()=>{
 assert.throws(()=>parse(base,'other'))
 for(const bad of [{investigations_closed:2},{risks:3},{actions_evaluated:4},{actions_verified_effective:3},{status:'draft'},{similar_reports:{...base.similar_reports,window_complete:true}},{similar_reports:{...base.similar_reports,observed_days:0}}])assert.throws(()=>parse({...base,...bad},'i'))
 assert.equal(parse({...base,status:'draft',similar_reports:null},'i').similar_reports,null)
})
