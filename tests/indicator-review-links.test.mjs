import test from 'node:test'
import assert from 'node:assert/strict'
import {parseIndicatorReview} from '../lib/aureka/indicator-review-links.ts'
const row={id:'l',kind:'risk',profile_version:1,status:'pending',rationale:'Synthetic mapping',risk_id:'r',risk_label:'Risk',can_review:true,can_withdraw:true,live:true}
const d={indicator_id:'i',version:1,target_text:'100%',risk_allowed:true,training_allowed:false,total:1,rows:[row],risks:[{id:'r',label:'Risk'}]}
test('review contract preserves profile and risk identity',()=>{assert.deepEqual(parseIndicatorReview(d,'i'),d);assert.throws(()=>parseIndicatorReview(d,'wrong'));assert.throws(()=>parseIndicatorReview({...d,rows:[{...row,kind:'training'}]},'i'));assert.throws(()=>parseIndicatorReview({...d,rows:[{...row,status:'approved'}]},'i'))})
test('empty reviewed source is not approved evidence',()=>{assert.equal(parseIndicatorReview({...d,total:0,rows:[],risks:[],risk_allowed:false},'i').training_allowed,false)})
