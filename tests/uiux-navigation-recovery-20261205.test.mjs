import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { currentNavigationId, searchVisibleDestinations } from '../lib/aureka/navigation-search.ts'
import { paginateGrid } from '../lib/aureka/grid-pagination.ts'

const groups = [
  {id:'quality_patient_safety',label:'Peningkatan Mutu dan Keselamatan Pasien',items:[{id:'quality_indicators',label:'Indikator Mutu'},{id:'future',label:'Rencana',status:'planned'}]},
  {id:'hospital_management',label:'Manajemen Rumah Sakit',items:[{id:'human_resources',label:'Sumber Daya Manusia'}]},
  {id:'education_training',label:'Pendidikan dan Pelatihan',items:[{id:'in_house_training',label:'In House Training'}]},
]
test('module search understands sidebar abbreviations and respects visible destinations',()=>{
  assert.deepEqual(searchVisibleDestinations(groups,' PMKP ').map(x=>x.item.id),['quality_indicators'])
  assert.deepEqual(searchVisibleDestinations(groups,'SDM').map(x=>x.item.id),['human_resources'])
  assert.deepEqual(searchVisibleDestinations(groups,'iht').map(x=>x.item.id),['in_house_training'])
  assert.deepEqual(searchVisibleDestinations(groups,'Manajemen RS SDM').map(x=>x.item.id),['human_resources'])
  assert.equal(searchVisibleDestinations(groups,'Rencana').length,0)
  assert.equal(searchVisibleDestinations(groups.slice(0,1),'SDM').length,0)
  assert.equal(searchVisibleDestinations(groups,'').length,3)
})
test('navigation does not falsely select a disabled, unknown or empty destination',()=>{
  const items=[{id:'first'},{id:'locked',disabled:true},{id:'last'}]
  assert.equal(currentNavigationId(items,'last'),'last')
  assert.equal(currentNavigationId(items,'locked'),undefined)
  assert.equal(currentNavigationId(items,'unknown'),undefined)
  assert.equal(currentNavigationId([],'first'),undefined)
})
test('candidate pagination keeps total and order without hiding later candidates',()=>{
  const rows=Array.from({length:62},(_,i)=>i+1)
  assert.deepEqual(paginateGrid(rows,1,25).rows,rows.slice(0,25))
  assert.deepEqual(paginateGrid(rows,3,25).rows,rows.slice(50))
  assert.equal(paginateGrid(rows,99,25).current,3)
  assert.equal(paginateGrid(rows,3,25).start,51)
})
test('workspace recovery retains cancellation and retry controls',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  const clinical=read('components/ClinicalDeathAuditWorkspace.tsx')
  assert.match(clinical,/abortSignal\(controller.signal\)/)
  assert.match(clinical,/readController.current = null/)
  assert.match(clinical,/finally \{/)
  assert.match(clinical,/onRetry=\{\(\) => void load\(\)\}/)
  assert.match(clinical,/candidatePage.rows/)
  const results=read('components/QualityResultsWorkspace.tsx')
  assert.match(results,/clearTimeout\(timer\)/)
  assert.match(results,/Pemuatan hasil audit melebihi batas waktu/)
})


test('shared UI exposes visible navigation and reachable overflowing options',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
  const nav=read('components/navigation/UnifiedModuleNavigation.tsx')
  const quick=read('components/navigation/ArcticQuickNavigation.tsx')
  const home=read('components/HomeClient.tsx')
  const css=read('app/aureka-navigation-pill.css')
  assert.match(quick,/Cari modul atau data/)
  assert.match(quick,/<kbd>Ctrl K<\/kbd>/)
  assert.match(nav,/edges.left \|\| edges.right/)
  assert.match(nav,/disabled=\{!edges.left\}/)
  assert.match(nav,/disabled=\{!edges.right\}/)
  assert.match(nav,/prefers-reduced-motion: reduce/)
  assert.match(css,/\.workspacePillScrollControls > button \{ min-width: 44px; min-height: 44px; \}/)
  assert.match(home,/breadcrumbParentLabel!==currentContainer/)
  assert.match(home,/<strong aria-current="page">\{currentContainer\}/)
})
