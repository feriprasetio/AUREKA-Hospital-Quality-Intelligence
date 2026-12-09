import { readWorkspaceHash } from '../lib/aureka/workspace-route.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('AUREKA navigation has independent primary and secondary active states', () => {
  const nav = read('components/navigation/UnifiedModuleNavigation.tsx')
  const home = read('components/HomeClient.tsx')
  assert.match(nav, /secondaryActiveId\?: string/)
  assert.match(nav, /onSubSelect\?: \(id: string\) => void/)
  assert.match(nav, /activeId=\{activeId\}/)
  assert.match(nav, /activeId=\{secondaryActiveId\}/)
  assert.match(home, /const activeNavPrimaryId=activeNestedNavGroup\?\.id\|\|activeNavDefaultGroup\|\|activeNavSelectedId/)
  assert.match(home, /const activeNavSecondaryId=activeNestedNavGroup\?activeNavSelectedId:''/)
  assert.ok(home.includes('activeId={activeNavPrimaryId}'))
  assert.ok(home.includes('secondaryActiveId={activeNavSecondaryId}'))
})

test('workspace error boundary resets when switching between contextual tabs and staff education workspaces', () => {
  const home = read('components/HomeClient.tsx')
  assert.match(home, /<ModuleErrorBoundary resetKey=\{currentContainer\}/)
  assert.match(home, /active==='staff'&&staffTab==='training'\?<InHouseTrainingWorkspace/)
  assert.match(home, /active==='staff'&&staffTab==='student-orientation'\?<StudentOrientationWorkspace/)
  assert.match(home, /moduleLabel=\{currentContainer\}/)
})

test('all navigation groups preserve the order and reveal the active destination', () => {
  const nav = read('components/navigation/UnifiedModuleNavigation.tsx')
  assert.match(nav, /items\.map\(item =>/)
  assert.match(nav, /ResizeObserver/)
  assert.match(nav, /aria-label=\{ariaLabel\}/)
  assert.match(nav, /aria-current=\{item\.id === selectedId/)
  assert.match(nav, /onSubSelect \?\? onSelect/)
})

test('Register Pasien exposes only Direktori and Pola Perawatan; Riwayat Episode is retired', () => {
  const home = read('components/HomeClient.tsx')
  const navigationRegistry = read('lib/aureka/module-registry.ts')
  const registry = read('components/PatientRegistryWorkspace.tsx')
  const directory = read('components/patient-registry/PatientIndexTab.tsx')
  const analysis = read('components/patient-registry/PatientMedicalRecordsAnalytics.tsx')
  assert.match(home, /case 'patients':/)
  assert.match(home, /registryTab=\{patientsRegistryTab\} onRegistryTabChange=\{setPatientsRegistryTab\}/)
  assert.match(home, /patientsRegistryTab==='directory'\?'direktori-pasien'/)
  assert.deepEqual(readWorkspaceHash('#pasien/rekapan-pasien'), {module:'patients',section:'directory'})
  assert.doesNotMatch(home, /patientsRegistryTab==='records'|childId==='records'/)
  assert.doesNotMatch(home, /id:'records',label:'Rekapan Episode'/)
  assert.ok(navigationRegistry.includes("{ id:'patient_directory', label:'Direktori Pasien', moduleId:'patients', childId:'overview' }"))
  assert.ok(navigationRegistry.includes("{ id:'patient_patterns', label:'Pola Perawatan', moduleId:'patients', childId:'analysis' }"))
  for (const hash of ['#pasien', '#pasien/register-pasien/ikhtisar', '#pasien/register-pasien/direktori-pasien']) {
    assert.deepEqual(readWorkspaceHash(hash), {module:'patients',section:'directory'})
  }
  assert.match(registry, /<PatientIndexTab/)
  assert.match(home, /search=\{globalSearch\}/)
  assert.doesNotMatch(directory, /search bar global pada header AUREKA|className="piHint"/)
  assert.doesNotMatch(directory, /<input[^>]+type="search"/)
  assert.match(analysis, /aureka_patient_record_analytics/)
  assert.match(analysis, /Lihat Pola Perawatan/)
  assert.match(analysis, /LOS/)
  assert.match(analysis, /ICD-10/)
  assert.doesNotMatch(registry, /registryTab\?:[^\n]*records|tab === 'records'|rekap-episode-pasien\.csv/)
  assert.doesNotMatch(registry, /aureka_patient_episodes_page/)
})

test('one final stylesheet normalizes tablists throughout workspace modules', () => {
  const layout = read('app/layout.tsx')
  const css = read('app/aureka-universal-tabs.css')
  assert.ok(read('app/aureka-global.css').includes("@import './aureka-universal-tabs.css'"))
  for (const selector of ['.workspaceViewTabList', '.prTabs', '.psTabs', '.rmTabs', '.aqTabs', '.qraTabs', '.mswTabs', '.mswDirectoryTabs', '[role="tablist"]']) {
    assert.ok(css.includes(selector), 'Missing universal tab selector ' + selector)
  }
  for (const token of ['#172a40', '#ffffff', '#dcebf8', '#164b7a', '#a0a8b2', '#edf3f8', '#397db5']) assert.ok(css.includes(token))
  assert.match(css, /data-mode="gelap"/)
  assert.match(css, /max-width: 720px/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  const alignment = css.slice(css.lastIndexOf('Final production alignment guard'))
  assert.match(alignment, /workspaceNavigationRailItems/)
  assert.match(alignment, /workspaceNavigationSubItems/)
  assert.match(alignment, /align-items: center !important/)
  assert.match(alignment, /box-sizing: border-box !important/)
  assert.match(alignment, /transform: none !important/)
  assert.match(alignment, /height: 34px !important/)
  assert.match(alignment, /height: 32px !important/)
})

test('the extra strip is mounted only for the current group’s subtabs', () => {
  const nav = read('components/navigation/UnifiedModuleNavigation.tsx')
  assert.match(nav, /subItems\.length > 0 &&/)
  assert.doesNotMatch(nav, /workspaceNavigationOverflow|<details/)
})

test('AUREKA exposes exactly eight requirement categories with role-filtered destinations and integrated NARA AI', () => {
  const home = read('components/HomeClient.tsx')
  const registry = read('lib/aureka/module-registry.ts')
  const css = read('app/typography.css')
  for (const id of ['command_center','patient_registry','clinical_performance','quality_patient_safety','hospital_management','education_training','director_supervisory_board','settings']) {
    assert.ok(registry.includes("id:'" + id + "'"), 'Missing domain ' + id)
  }
  const navStart = registry.indexOf('export const AUREKA_NAVIGATION_GROUPS')
  const navEnd = registry.indexOf('] as const', navStart)
  const navRegistry = registry.slice(navStart, navEnd)
  assert.equal((navRegistry.match(/\{ id:'(?:command_center|patient_registry|clinical_performance|quality_patient_safety|hospital_management|education_training|director_supervisory_board|settings)'/g)||[]).length,8)
  const spatial = read('components/navigation/ArcticCategoryNavigation.tsx')
  assert.match(home, /<ArcticCategoryNavigation[^>]*groups=\{visibleSidebarDomains\}/)
  assert.match(spatial,/aria-label="Kategori utama AUREKA"/)
  assert.doesNotMatch(navRegistry,/nara_ai|cross_domain_analytics/)
  assert.match(navRegistry,/id:'dashboard', label:'Dashboard', moduleId:'home'/)
  assert.match(spatial,/aria-expanded=\{inline\?accordion===group\.id/)
  assert.match(home,/workspaceGlobalServiceButton/)
  assert.match(home,/Buka NARA AI/)
  assert.match(home,/Buka Pusat Komunikasi/)
  assert.ok(home.includes('permissionFlags.readPicPerformance'))
  assert.match(home,/<ArcticQuickNavigation groups=\{visibleSidebarDomains\}/)
  assert.match(read('components/navigation/ArcticQuickNavigation.tsx'),/aria-keyshortcuts="Control\+K Meta\+K"/)
  assert.ok(home.includes('workspaceNaraButton'))
  assert.ok(home.includes('workspaceInboxButton'))
  assert.match(home,/visibleModuleIds\.has\(item\.moduleId\)/)
  assert.match(css,/Hybrid Navigation V3/)
  assert.match(css,/data-mode="gelap"/)
})