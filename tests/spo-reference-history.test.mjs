import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSpoHistory,parseSpoCandidates} from '../lib/aureka/spo-reference-history.ts'
const row={id:'h',target_kind:'action',target_id:'a',label:'Synthetic',linked_at:'2026-11-30T00:00:00Z',withdrawn_at:null,status_at_link:'draft',revision:'01',content_matches:false}
test('historical reference preserves original revision and reports change',()=>{const d={sop_id:'s',status:'approved',revision:'02',total:1,rows:[row]};assert.deepEqual(parseSpoHistory(d,'s'),d);assert.throws(()=>parseSpoHistory(d,'other'));assert.throws(()=>parseSpoHistory({...d,total:2,rows:[row,row]},'s'))})
test('target catalog rejects wrong scope',()=>{const x={sop_id:'s',kind:'indicator',rows:[{source_id:'i',label:'Synthetic',source_status:'published'}]};assert.equal(parseSpoCandidates(x,'s','indicator').length,1);assert.throws(()=>parseSpoCandidates(x,'s','fmea'))})
