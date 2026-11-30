import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('clinical data-first surfaces are reversible and preserve audit actions',()=>{
 const shell=read('components/HomeClient.tsx'),cp=read('components/ClinicalPathwayWorkspace.tsx'),acd=read('components/ClinicalDeathAuditWorkspace.tsx')
 assert.match(shell,/<ClinicalPathwayWorkspace dataFirst=\{arcticPreview\}/)
 assert.match(shell,/<ClinicalDeathAuditWorkspace dataFirst=\{arcticPreview\}/)
 assert.match(cp,/label="Register kandidat Clinical Pathway" dataFirst/)
 assert.match(cp,/label="Register audit Clinical Pathway" dataFirst/)
 assert.match(cp,/newAuditFromCandidate\(candidate\)/)
 assert.match(cp,/openAudit\(a\)/)
 assert.match(acd,/dataFirst&&<details className="continuumOnDemandSummary"/)
 assert.match(acd,/onClick=\{\(\) => openReview\(episode, previous\)\}/)
})
test('Realcost detail uses guarded existing read path, keyboard action and distinct error state',()=>{
 const rc=read('components/RealcostAuditWorkspace.tsx')
 assert.match(rc,/requestSensitiveAccess\(/)
 assert.match(rc,/if \(!canReadDetail\) return/)
 assert.match(rc,/label="Register episode Audit Realcost" dataFirst=\{dataFirst\}/)
 assert.match(rc,/aria-label=\{'Buka detail episode '\+row.source_row\}/)
 assert.match(rc,/detailError \? <div role="alert">/)
 assert.match(rc,/request!==detailRequest.current/)
})
