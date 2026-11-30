import test from 'node:test'
import assert from 'node:assert/strict'
import {parseMinutesWorkspace} from '../lib/aureka/minutes-decision.ts'
const at='2026-11-30T00:00:00Z'
const minutes={id:'m',summary:'Synthetic',decisions_json:['Decision one'],finalized_at:at,updated_at:at}
const revision={id:'r',revision_no:1,summary:'Synthetic',decisions_json:['Decision one'],finalized_at:at,current_final:true,links:[{decision_no:1,action_id:'a',title:'Action',status:'berjalan',active:true}]}
const d={meeting_id:'m1',minutes,revisions:[revision],actions:[{id:'a',title:'Action',status:'berjalan'}]}
test('final revision and link provenance',()=>{assert.deepEqual(parseMinutesWorkspace(d,'m1'),d);assert.throws(()=>parseMinutesWorkspace({...d,revisions:[{...revision,links:[{...revision.links[0],decision_no:2}]}]},'m1'));assert.throws(()=>parseMinutesWorkspace(d,'wrong'))})
test('draft and historical revision are distinct',()=>{assert.equal(parseMinutesWorkspace({...d,minutes:{...minutes,finalized_at:null},revisions:[{...revision,current_final:false}]},'m1').revisions[0].current_final,false);assert.throws(()=>parseMinutesWorkspace({...d,minutes:{...minutes,finalized_at:null}},'m1'));assert.deepEqual(parseMinutesWorkspace({meeting_id:'m1',minutes:null,revisions:[],actions:[]},'m1').actions,[])})
