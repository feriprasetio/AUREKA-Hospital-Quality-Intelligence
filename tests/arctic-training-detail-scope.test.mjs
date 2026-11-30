import test from 'node:test'
import assert from 'node:assert/strict'
import {validateTrainingDetail,matchesTrainingSnapshot} from '../lib/aureka/training-detail-scope.ts'
const p={id:'p1',event_id:'e1'}
const c={id:'c1',event_id:'e1',participant_id:'p1',revoked_at:null}
test('IHT detail cannot reuse rows from another event or duplicate certificate',()=>{
 assert.equal(validateTrainingDetail('e1',[p],[c]),true)
 assert.equal(validateTrainingDetail('e1',[],[]),true)
 assert.equal(validateTrainingDetail('e1',[{...p,event_id:'e2'}],[c]),false)
 assert.equal(validateTrainingDetail('e1',[p],[{...c,event_id:'e2'}]),false)
 assert.equal(validateTrainingDetail('e1',[p],[c,{...c,id:'c2'}]),false)
 assert.equal(validateTrainingDetail('e1',null,[c]),false)
})
test('frozen certificate snapshot must bind both nested and top-level identity',()=>{
 const snapshot={kind:'in_house_training',event_id:'e1',participant_id:'p1',layout:{},data:{event:{id:'e1'},participant:p}}
 assert.equal(matchesTrainingSnapshot(snapshot,'e1','p1'),true)
 assert.equal(matchesTrainingSnapshot({...snapshot,data:{...snapshot.data,participant:{...p,event_id:'e2'}}},'e1','p1'),false)
 assert.equal(matchesTrainingSnapshot({...snapshot,participant_id:'p2'},'e1','p1'),false)
 assert.equal(matchesTrainingSnapshot(null,'e1','p1'),false)
})
