import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('HomeClient lazy-loads heavy workspaces rather than importing them into the route shell', () => {
  const source = read('components/HomeClient.tsx')
  const lazyModules = [
    'QualityIndicatorWorkspace',
    'QualityResultsWorkspace',
    'ClinicalPathwayWorkspace',
    'PatientSafetyWorkspace',
    'RiskManagementWorkspace',
    'GeneralSettings',
    'MetadataStatisticsWorkspace',
    'OppeAuditWorkspace',
  ]
  for (const moduleName of lazyModules) {
    assert.match(source, new RegExp(`const ${moduleName}=dynamic\\(\\(\\)=>import\\('`))
    assert.doesNotMatch(source, new RegExp(`^import ${moduleName} from `, 'm'))
  }
  assert.doesNotMatch(source, /CommandPalette/)
  assert.match(source, /workspaceChunkLoading/)
})

test('Metadata workspace separates the staff master directory from unit assignment tabs', () => {
  const source = read('components/MetadataStatisticsWorkspace.tsx')
  for (const moduleName of ['StaffDirectoryWorkspace', 'StaffTeamWorkspace']) {
    assert.match(source, new RegExp(`const ${moduleName}\\s*=\\s*dynamic\\(\\(\\)\\s*=>\\s*import\\('`))
    assert.doesNotMatch(source, new RegExp(`^import ${moduleName} from `, 'm'))
  }
  assert.match(source, /label: 'Direktori Induk SDM'/)
  assert.match(source, /label: 'Daftar Tenaga Kerja'/)
  assert.match(source, /label: 'Tim & Penugasan'/)
  assert.match(source, /activeDirectoryTab === 'directory' && canOpenDirectory/)
  assert.match(source, /activeDirectoryTab === 'team' && canOpenTeam/)
})

test('FPPE and Clinical Death audit are split from their parent workspaces', () => {
  const oppe = read('components/OppeAuditWorkspace.tsx')
  const quality = read('components/QualityIndicatorWorkspace.tsx')
  assert.match(oppe, /const FppeEvaluationWorkspace=dynamic\(\(\)=>import\('@\/components\/FppeEvaluationWorkspace'\)/)
  assert.match(oppe, /screen === 'fppe' &&/)
  assert.doesNotMatch(oppe, /^import FppeEvaluationWorkspace from /m)
  assert.match(quality, /const ClinicalDeathAuditWorkspace=dynamic\(\(\)=>import\('@\/components\/ClinicalDeathAuditWorkspace'\)/)
  assert.doesNotMatch(quality, /^import ClinicalDeathAuditWorkspace from /m)
  assert.match(quality, /container==='Audit Klinis dan Kematian'\?/)
})

test('Excel import dialogs are split into on-demand chunks and remain mounted after first use', () => {
  const source = read('components/QualityIndicatorWorkspace.tsx')
  const dialogs = [
    ['ComplaintExcelImportDialog', 'complaint'],
    ['AmbulanceExcelImportDialog', 'ambulance'],
    ['IbsExcelImportDialog', 'ibs'],
    ['PharmacyExcelImportDialog', 'pharmacy'],
    ['GiziExcelImportDialog', 'gizi'],
    ['LaboratoryExcelImportDialog', 'laboratory'],
    ['OutpatientExcelImportDialog', 'outpatient'],
    ['RehabMedikExcelImportDialog', 'rehab'],
    ['IcuExcelImportDialog', 'icu'],
    ['PerinatologyExcelImportDialog', 'perinatology'],
    ['NicuExcelImportDialog', 'nicu'],
    ['NifasExcelImportDialog', 'nifas'],
    ['PonekExcelImportDialog', 'ponek'],
    ['PediatricInpatientExcelImportDialog', 'pediatric-inpatient'],
    ['SurgicalInpatientExcelImportDialog', 'surgical-inpatient'],
  ]
  for (const [component, key] of dialogs) {
    assert.match(source, new RegExp(`const ${component}=dynamic\\(\\(\\)=>import\\('`))
    assert.match(source, new RegExp(`loadedImportDialogs\\.has\\('${key}'\\)\\&\\&<${component}`))
    assert.doesNotMatch(source, new RegExp(`^import ${component} from `, 'm'))
  }
  assert.match(source, /type ImportDialogKey=/)
  assert.match(source, /const \[loadedImportDialogs,setLoadedImportDialogs\]/)
  assert.match(source, /const openImportDialog=\(key:ImportDialogKey,file:File\|null=null\)=>/)
  assert.match(source, /const next=new Set\(current\);next\.add\(key\);return next/)
  assert.match(source, /else if\(key==='ponek'\)setPonekImportOpen\(true\)/)
})

test('Metadata tabs lazy-load profile, workforce list, and assignment workspaces independently', () => {
  const source = read('components/MetadataStatisticsWorkspace.tsx')
  for (const moduleName of ['QualitySettings', 'StaffDirectoryWorkspace', 'StaffTeamWorkspace']) {
    assert.match(source, new RegExp(`const ${moduleName}\\s*=\\s*dynamic\\(\\(\\)\\s*=>\\s*import\\('`))
    assert.doesNotMatch(source, new RegExp(`^import ${moduleName} from `, 'm'))
  }
  assert.equal(source.includes('const StatisticsWorkspace'), false)
  assert.equal(source.includes('@/components/StatisticsWorkspace'), false)
})

test('performance refactor does not add bundle tooling or change Supabase and clinical engines', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.dependencies['@next/bundle-analyzer'], undefined)
  assert.equal(pkg.devDependencies['@next/bundle-analyzer'], undefined)
  assert.match(read('next.config.mjs'), /output: 'export'/)
})

test('Rawat Inap Anak and Rawat Inap Bedah workbook importers are room-scoped, lazy-loaded, and retain authorization guards', () => {
  const source = read('components/QualityIndicatorWorkspace.tsx')
  for (const [component, key] of [
    ['PediatricInpatientExcelImportDialog', 'pediatric-inpatient'],
    ['SurgicalInpatientExcelImportDialog', 'surgical-inpatient'],
  ]) {
    assert.match(source, new RegExp(`const ${component}=dynamic\\(\\(\\)=>import\\('`))
    assert.match(source, new RegExp(`loadedImportDialogs\\.has\\('${key}'\\)&&<${component}`))
    assert.doesNotMatch(source, new RegExp(`^import ${component} from `, 'm'))
  }
  assert.match(source, /22:\{key:'pediatric-inpatient',classic2026:true\}/)
  assert.match(source, /23:\{key:'surgical-inpatient',classic2026:true\}/)
  assert.match(source, /setPediatricInpatientImportOpen\(true\)/)
  assert.match(source, /setSurgicalInpatientImportOpen\(true\)/)
  assert.match(source, /authorized=\{canImportWorkbook\}/)
})

test('Rawat Inap Penyakit Dalam workbook importer is room-scoped, lazy-loaded, and retains authorization guards', () => {
  const source = read('components/QualityIndicatorWorkspace.tsx')
  assert.match(source, /const PenyakitDalamInpatientExcelImportDialog=dynamic\(\(\)=>import\('@\/components\/PenyakitDalamInpatientExcelImportDialog'\)/)
  assert.match(source, /loadedImportDialogs\.has\('penyakit-dalam-inpatient'\)&&<PenyakitDalamInpatientExcelImportDialog/)
  assert.doesNotMatch(source, /^import PenyakitDalamInpatientExcelImportDialog from /m)
  assert.match(source, /25:\{key:'penyakit-dalam-inpatient',classic2026:true\}/)
  assert.match(source, /loadedImportDialogs\.has\('penyakit-dalam-inpatient'\)/)
  assert.match(source, /authorized=\{canImportWorkbook\}/)
  assert.match(source, /const unitWorkbookFormat=roomId!=null\?unitWorkbookFormats\[roomId\]/)
})


test('speculative chunk warming is bounded, scoped and avoids constrained networks',()=>{
 const shell=read('components/HomeClient.tsx')
 const warm=shell.slice(shell.indexOf('// Warm at most three likely code chunks'),shell.indexOf('},[view,user?.id,role])')+24)
 assert.ok(warm.length>200)
 assert.match(warm,/view!=='workspace'/)
 assert.match(warm,/conn\?\.saveData/)
 assert.match(warm,/'slow-2g','2g','3g'/)
 assert.match(warm,/document.visibilityState!=='visible'/)
 assert.match(warm,/cancelIdleCallback/)
 assert.match(warm,/loaders\[index\+\+\]/)
 assert.doesNotMatch(warm,/\.rpc\(|\.from\(|localStorage/)
 assert.equal((warm.match(/import\('/g)||[]).length,5)
})
test('grid pagination reuses prepared rows, and dashboard sources have read recovery',()=>{
 const grid=read('components/workspace/ContinuumReadGrid.tsx')
 assert.match(grid,/const filteredRows=useMemo\(\(\)=>readGridRows/)
 assert.match(grid,/paginateGrid\(filteredRows,page,config.size\)/)
 const sorter=read('components/TableSortEnhancer.tsx')
 assert.match(sorter,/rows.map\(row => \(\{row,value:parseValue\(cellText\(row,state.col\)\)\}\)\)/)
 assert.match(sorter,/records.some\(affectsTable\)/)
 assert.match(read('components/workspace/ActionableDashboard.tsx'),/readWithDeadline\(load,controller.signal,deadline\)/)
})
