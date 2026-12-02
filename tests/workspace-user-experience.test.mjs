import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('shared layout contract covers module controls without hiding data or input actions',()=>{
 const css=read('app/aureka-user-experience.css')
 for(const token of ['.qraActions','.spmFilters','.qrcToolbar','.oppeFilters','.acdToolbarFields','.sdFilters','.soToolbar','.psFilterGrid','.aqFilterActions','.workspaceTableViewport'])assert.ok(css.includes(token),token)
 assert.doesNotMatch(css,/display:\s*none/)
 assert.match(css,/label:not\(\[hidden\]\)/)
 assert.match(css,/min-height: 44px/)
})
test('temporary SPM and clinical data warnings survive simplified language',()=>{
 const spm=read('components/SpmWorkspace.tsx')
 assert.match(spm,/<strong>Data sementara:<\/strong>/)
 assert.match(spm,/bukan per pasien berbeda/)
 assert.match(spm,/<summary>Rincian sumber perhitungan<\/summary>/)
 assert.match(read('components/patient-registry/PatientCarePatternPanel.tsx'),/bukan hasil resmi OPPE atau publikasi/)
})
test('risk detail omits technical schema name and keeps source evidence',()=>{
 const risk=read('components/RiskManagementWorkspace.tsx')
 assert.match(risk,/<h4>Sumber data<\/h4>/)
 assert.match(risk,/previewRow.source_sheet/)
 assert.doesNotMatch(risk,/<dd>aureka_risk\.risk_register<\/dd>/)
})
