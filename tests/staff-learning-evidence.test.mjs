import test from 'node:test'
import assert from 'node:assert/strict'
import {parseStaffLearningEvidence as parse} from '../lib/aureka/staff-learning-evidence.ts'
const row={participant_id:'p',event_id:'e',title:'Pelatihan',event_type:'iht',room_id:6,start_at:'2026-01-01T01:00:00Z',end_at:'2026-01-01T05:00:00Z',assessments:3,passed_assessments:1,not_passed_assessments:1,later_oppe:2,later_fppe:0}
const base={staff_id:'s',basis:'recorded_assessment_temporal_followup_v1',window_days:180,total:1,rows:[row]}
test('learning evidence refuses scope and count inconsistencies',()=>{
 assert.deepEqual(parse(base,'s'),base)
 assert.throws(()=>parse(base,'other'))
 for(const bad of [{passed_assessments:3},{later_fppe:-1},{end_at:null},{room_id:0}])assert.throws(()=>parse({...base,rows:[{...row,...bad}]},'s'))
 assert.throws(()=>parse({...base,total:2,rows:[row,row]},'s'))
 assert.equal(parse({...base,total:0,rows:[]},'s').total,0)
})
