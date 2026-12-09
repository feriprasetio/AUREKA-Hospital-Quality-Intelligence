import { readWorkspaceHash } from '../lib/aureka/workspace-route.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const home = read('components/HomeClient.tsx')
const navCss = read('app/aureka-navigation-consolidated.css')
const results = read('components/QualityResultsWorkspace.tsx')
const audit = read('components/QualityIndicatorWorkspace.tsx')
const patientRegistry = read('components/PatientRegistryWorkspace.tsx')
const patientIndex = read('components/patient-registry/PatientIndexTab.tsx')

test('Superadmin starts with whole-hospital scope and can choose any room', () => {
  assert.ok(home.includes("[allRoomsScope,setAllRoomsScope]=useState(true)"))
  assert.ok(home.includes("if(raw==='all'){updateWorkspaceRoom(null);return}"))
  assert.ok(home.includes("lockRoomScope={admin&&!allRoomsScope}"))
})

test('workspace uses one static contextual tab rail; navigation maps are removed', () => {
  assert.ok(home.includes("import UnifiedModuleNavigation from '@/components/navigation/UnifiedModuleNavigation'"))
  assert.ok(home.includes('<UnifiedModuleNavigation'))
  assert.ok(home.includes('activeNestedNavGroup'))
  assert.ok(home.includes('activeRailTitle'))
  assert.ok(home.includes("const activeRailItems=activeNavGroups"))
  for (const legacy of ['WorkspaceModuleMap', 'mapNodes', 'wmmMap']) assert.ok(!home.includes(legacy))
  assert.ok(navCss.includes('.workspaceNavigationRail'))
  assert.ok(!/onPointerEnter|onPointerLeave|wmmMapPanel/.test(navCss))
})

test('the quality rail groups results into two subtabs while isolating the logbook', () => {
  assert.match(home, /id:'quality-results',label:'Hasil Capaian dan Analitik',children:\[/)
  assert.match(home, /id:'result-unit',label:'Per Unit'/)
  assert.match(home, /id:'result-category',label:'Per Kategori'/)
  assert.match(home, /id:'quality-reconciliation',label:'Validasi dan Rekonsiliasi'/)
  assert.doesNotMatch(home, /qualityLogbookResultsStack|<h2>Hasil Capaian Indikator Mutu<\/h2>/)
  assert.ok(home.includes("const activeNestedNavGroup=activeNavGroups.find"))
  assert.ok(home.includes('title={activeRailTitle}'))
  assert.ok(home.includes("const activeRailItems=activeNavGroups"))
  assert.ok(home.includes('activeId={activeNavPrimaryId}'))
  assert.ok(home.includes('secondaryActiveId={activeNavSecondaryId}'))
  assert.ok(home.includes('onSubSelect={selectContextualTab}'))
  assert.ok(home.includes('navigateWorkspace(activeNavModuleId,'))
})

test('sidebar renders eight role-filtered categories from the central registry and contains no legacy tree menu', () => {
  const registry = read('lib/aureka/module-registry.ts')
  const spatial = read('components/navigation/ArcticCategoryNavigation.tsx')
  assert.match(home, /<ArcticCategoryNavigation[^>]*groups=\{visibleSidebarDomains\}/)
  assert.match(spatial, /available\.map\(group=>/)
  assert.match(spatial, /aria-expanded=\{inline\?accordion===group\.id/)
  assert.match(spatial, /hidden=\{accordion!==group\.id\}/)

  for (const id of ['command_center','patient_registry','clinical_performance','quality_patient_safety','hospital_management','education_training','director_supervisory_board','settings']) assert.ok(registry.includes("id:'" + id + "'"), id)
  assert.match(spatial, /onSelect\(group\.id,item\)/)
  assert.match(home, /onSelect=\{selectDomainDestination\}/)
  for (const legacy of ['sidebarTreeChildren', 'sidebarNestedGroup', 'closedNav', 'toggleNav(']) assert.ok(!home.includes(legacy))
  assert.ok(!home.includes("aria-expanded={hasKids"))
  assert.ok(home.includes('AUREKA_SIDEBAR_DOMAINS'))
})

test('navigation rail visually follows the current AUREKA workspace tabs', () => {
  const globalNavigation = read('app/aureka-global-navigation.css')
  const rootLayout = read('app/layout.tsx')
  assert.ok(rootLayout.includes('<html lang="id" data-skin="arktik"'))
  assert.ok(!globalNavigation.includes('html[data-skin="arktik"][data-theme]'))
  assert.ok(globalNavigation.includes('html[data-skin="arktik"] body .workspaceRoot.workspaceDesk[data-aureka-theme]'))
  const navigation = read('app/aureka-navigation-consolidated.css')
  const workspace = read('app/workspace-desk.css')
  assert.ok(navigation.includes('background: #f1f5ef !important;'))
  assert.ok(navigation.includes('border: 1px solid #e0e7dc !important;'))
  assert.ok(navigation.includes('border-radius: 6px !important;'))
  assert.ok(navigation.includes('background: #fff !important;'))
  assert.ok(navigation.includes('color: #205f46 !important;'))
  assert.ok(navigation.includes('min-height: 34px !important;'))
  assert.ok(workspace.includes('background: var(--aureka-header-hover) !important;'))
  assert.ok(workspace.includes('border-color: var(--aureka-control-edge) !important; background: var(--aureka-header-control) !important; color: var(--aureka-color-foreground) !important;'))
})

test('module-local search controls are hidden while header search dispatch remains available', () => {
  assert.ok(home.includes('workspaceGlobalSearchInput'))
  assert.ok(home.includes('dispatchWorkspaceSearch(e.target.value)'))
  assert.ok(home.includes('aureka:workspace-search'))
  for (const selector of ['.prSearch', '.rmSearch', '.sdSearch', '.acdLocalSearch', '.cpLocalSearch', '.psLocalSearch', '.oppeLocalSearch', '.fppeLocalSearch', '.adminLocalSearch', '.qualitySettingsLocalSearch']) {
    assert.ok(navCss.includes(selector), 'Missing hidden local-search selector: ' + selector)
  }
  assert.ok(home.includes('search={globalSearch}'))
  assert.doesNotMatch(patientIndex, /<input[^>]+type="search"/)
})

test('Superadmin logbook opens a privacy-safe index of every active room', () => {
  assert.ok(audit.includes('if(isAdmin)return null'))
  assert.ok(audit.includes('Logbook semua ruangan'))
  assert.ok(audit.includes("sb.rpc('aureka_quality_room_month_counts'"))
  assert.ok(audit.includes('aggregateRoomOverviewCounts(rooms,data??[])'))
  assert.ok(!audit.includes("select('id',{count:'exact',head:true})"))
  assert.ok(audit.includes('onRoomChange?.(nextRoomId)'))
  const roomIndex = audit.slice(audit.indexOf('aria-label="Logbook semua ruangan"'), audit.indexOf('return <div className="aq aqAuditWorkspace">'))
  assert.match(roomIndex, /summary\.records\.toLocaleString/)
  assert.doesNotMatch(roomIndex, /nama_pasien|no_rm|core_data/)
})

test('quality results always read every service-date source so single-unit views do not drop records', () => {
  const dataset = read('lib/aureka/quality-result-dataset.ts')
  assert.match(results, /readCachedIndicatorResultDataset\(sb,year,selectedRoom,controller\.signal\)/)
  assert.match(results, /setIndicatorData\(indicatorDataset\)/)
  assert.match(dataset, /const indicatorRecordSelect = '[^']*core_record_date:core_data->>record_date,admission_at:core_data->>admission_at/)
  // Isi formulir dibaca terpisah hanya untuk catatan tanpa tanggal layanan atau indikator berbasis form.
  assert.match(dataset, /const formSourceSelect = 'id,form_fields:core_data->form_fields,form_data:core_data->form_data'/)
  assert.match(dataset, /isOutpatientWaitingIndicator\(p\.room_id, p\.code\)/)
  assert.match(dataset, /\.select\(indicatorRecordSelect\)/)
  assert.match(dataset, /if \(selectedRoom != null\) request = request\.eq\('room_id', selectedRoom\)/)
  assert.match(dataset, /record_date: row\.core_record_date/)
  assert.match(dataset, /admission_at: row\.admission_at/)
  const publication = read('supabase/functions/aureka-public-dashboard/index.ts')
  assert.match(publication, /readIndicatorResultDataset\(null,year,null,signal,true,'validated',undefined,async/)
  assert.match(read('supabase/functions/aureka-inm-calculate/index.ts'), /readIndicatorResultDataset\(userClient,year,null,req\.signal,true\)/)
  assert.match(dataset, /if \(inmOnly\) request = request\.ilike\('indicator_type', 'INM%'\)/)
  assert.match(dataset, /if \(inmOnly\) request = request\.eq\('status','validated'\)\.in\('room_id', roomIds \?\? \[\]\)/)
  assert.ok(!results.includes('selectedRoom === 5 || selectedRoom === 11'))
  assert.ok(!read('lib/aureka/quality-result-dataset.ts').includes('selectedRoom === 5 || selectedRoom === 11'))
  assert.ok(results.includes('computeQualityInWorker'))
  assert.ok(read('lib/aureka/quality-computation.ts').includes('calculateIndicatorResultsForProfiles'))
})

test('patient records remain read-only and do not duplicate the indicator logbook input', () => {
  assert.ok(patientRegistry.includes('PatientIndexTab'))
  assert.ok(patientRegistry.includes('PatientMedicalRecordsAnalytics'))
  assert.doesNotMatch(patientRegistry, /registryTab.*records|Riwayat Episode.*section/)
  assert.ok(!patientRegistry.includes('QualityIndicatorWorkspace'))
  assert.ok(!patientRegistry.includes('Tambah Episode'))
  assert.deepEqual(readWorkspaceHash('#pasien/register-pasien/tambah-pasien'), {module:'quality',section:'audit-indicators'})
  assert.ok(audit.includes("q().rpc('save_quality_logbook'"))
})


test('navigation rail is condensed for table-first workflows without removing tab affordances', () => {
  assert.match(navCss, /AUREKA table-first logbook density/)
  assert.match(navCss, /\.workspaceNavigationRailTitle \{[\s\S]*min-height: 24px !important/)
  assert.match(navCss, /\.workspaceNavigationRailItem \{[\s\S]*min-height: 23px !important/)
  assert.ok(navCss.includes('background: #fff !important;'))
  assert.ok(navCss.includes('color: #205f46 !important;'))
})


test('Arktik navigation uses a darker blue module shape and lighter blue sub-tab shapes', () => {
  const navigation = read('app/aureka-navigation-consolidated.css')
  assert.match(navigation, /AUREKA Arktik blue tab hierarchy/)
  assert.match(navigation, /workspaceNavigationRailTitle \{[\s\S]*background: #d7e5f2 !important/)
  assert.match(navigation, /workspaceNavigationRailItem \{[\s\S]*background: #edf4fa !important/)
  assert.match(navigation, /workspaceNavigationRailItem\.active \{[\s\S]*background: #dce9f5 !important/)
  assert.match(navigation, /data-mode="gelap"[\s\S]*workspaceNavigationRailItem\.active/)
})


test('Arktik module tabs use blue shapes and lighter blue subtabs', () => {
  const css = read('app/aureka-navigation-consolidated.css')
  const start = css.indexOf('AUREKA Arktik navigation blue hierarchy')
  assert.ok(start >= 0)
  const blue = css.slice(start)
  assert.match(blue, /workspaceNavigationRail \.workspaceNavigationRailTitle \{[\s\S]*background: #d4e4f2 !important/)
  assert.match(blue, /workspaceNavigationRail \.workspaceNavigationRailItem \{[\s\S]*background: #edf5fb !important/)
  assert.match(blue, /workspaceNavigationRail \.workspaceNavigationRailItem\.active \{[\s\S]*background: #dcebf8 !important/)
  assert.match(blue, /data-mode="gelap"[\s\S]*workspaceNavigationRailItem\.active/)
})


test('global contextual navigation cannot disappear when a module route lacks a registry match', () => {
  assert.match(home, /const activeNavModuleLabel=MODS\.find.*\|\|\(active==='home'\?'Dashboard':active\)/)
  const globalNavigation = read('app/aureka-global-navigation.css')
  assert.ok(globalNavigation.includes('html[data-skin="arktik"] body .workspaceRoot.workspaceDesk[data-aureka-theme] .workspaceNavigationRail {'))
  assert.ok(globalNavigation.includes('visibility: visible !important;'))
  assert.ok(globalNavigation.includes('background: #172a40 !important;'))
  assert.ok(globalNavigation.includes('background: #dcebf8 !important;'))
  assert.ok(globalNavigation.includes('background: #edf4fa !important;'))
})
