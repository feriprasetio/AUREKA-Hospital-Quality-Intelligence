import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewWorkflowStages} from '../lib/aureka/workflow-review.ts'
test('RTL workflow stages preserve existing method and never infer completion',()=>{
 const a={id:'a',title:'RTL',status:'terverifikasi',responsible_level:'UNIT',due_date:null,improvement_method:'PDCA',cycle_plan:' rencana ',cycle_do:' ',cycle_study_check:'hasil',cycle_act:''}
 const stages=reviewWorkflowStages(a)
 assert.deepEqual(stages.map(x=>x.recorded),[true,false,true,false])
 assert.equal(stages[2].label,'Check')
 assert.equal(stages[0].text,'rencana')
 assert.equal(reviewWorkflowStages({...a,improvement_method:'PDSA'})[2].label,'Study')
 assert.equal(a.status,'terverifikasi')
})
