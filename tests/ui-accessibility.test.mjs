import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('shared dialog controller traps keyboard focus and restores focus', () => {
  const source = read('components/layout/useAccessibleDialog.ts')
  assert.match(source, /event\.key === 'Escape'/)
  assert.match(source, /event\.key !== 'Tab'/)
  assert.match(source, /dialogStack\.at\(-1\) !== dialog/)
  assert.match(source, /event\.shiftKey \? last : first/)
  assert.match(source, /remaining\.contains\(previousFocus\)/)
  assert.match(source, /previousFocus\.focus\(\{ preventScroll: true \}\)/)
})

test('spatial settings use an accessible modal and navigation popovers restore focus', () => {
 const home=read('components/HomeClient.tsx')
 const settings=read('components/navigation/SpatialNavigationSettings.tsx')
 const modal=read('components/ui/AurekaModal.tsx')
 const nav=read('components/navigation/ArcticCategoryNavigation.tsx')
 assert.match(home,/id="spatial-settings-trigger"[^>]*aria-haspopup="dialog"/)
 assert.match(settings,/<AurekaModal open=\{open\} onClose=\{onClose\}/)
 assert.match(modal,/useAccessibleDialog<HTMLDivElement>/)
 assert.match(modal,/aria-modal="true"/)
 assert.match(nav,/event\.key==='Escape'/)
 assert.match(nav,/trigger\.current\?\.focus\(\)/)
 assert.match(nav,/aria-label=\{group\.label\}/)
})

test('patient safety incident fields expose labels and required-field validation', () => {
  const source = read('components/PatientSafetyWorkspace.tsx')
  assert.match(source, /htmlFor=\{\x60incident-field-\$\{field\.code\}\x60\}/)
  assert.match(source, /aria-labelledby=\{\x60incident-field-\$\{field\.code\}-label\x60\}/)
  assert.match(source, /aria-invalid=\{fieldInvalid \|\| undefined\}/)
  assert.match(source, /aria-describedby=\{fieldDescribedBy\}/)
  assert.match(source, /id=\{fieldErrorId\}/)
})

test('core administration search and row controls have accessible names', () => {
  const source = read('components/GeneralSettings.tsx')
  assert.match(source, /aria-label="Cari unit kerja"/)
  assert.match(source, /aria-label="Cari pengguna berdasarkan nama, username, email, atau unit"/)
  assert.match(source, /aria-label=\{\x60Unit utama untuk/)
  assert.match(source, /aria-label=\{\x60Role untuk/)
})

test('settings errors are announced as alerts while success stays polite', () => {
  const source = read('components/GeneralSettings.tsx')
  assert.match(source, /role=\{msgIsError \? 'alert' : 'status'\}/)
  assert.match(source, /aria-live=\{msgIsError \? 'assertive' : 'polite'\}/)
  assert.match(source, /role=\{pwMsg\.ok \? 'status' : 'alert'\}/)
})

test('quality metadata messages distinguish errors from successful updates', () => {
  const source = read('components/QualitySettings.tsx')
  assert.match(source, /role=\{\/gagal\|belum\|tidak ditemukan\|wajib\|sudah aktif\/i\.test\(msg\) \? 'alert' : 'status'\}/)
  assert.match(source, /aria-live=\{\/gagal\|belum\|tidak ditemukan\|wajib\|sudah aktif\/i\.test\(msg\) \? 'assertive' : 'polite'\}/)
})

test('key workspace dialogs declare an accessible role and focus controller', () => {
  const staff = read('components/StaffDirectoryWorkspace.tsx')
  const oppe = read('components/OppeAuditWorkspace.tsx')
  const risk = read('components/RiskManagementWorkspace.tsx')
  const safety = read('components/PatientSafetyWorkspace.tsx')
  assert.match(staff, /ref=\{editDialogRef\}[^>]*role="dialog"/)
  assert.match(oppe, /ref=\{ruleDialogRef\}[^>]*role="dialog"/)
  assert.match(risk, /ref=\{modalRef\}[^>]*role="dialog"/)
  assert.match(safety, /ref=\{dialogRef\}[^>]*role="dialog"/)
})


test('critical SPM and patient safety saves have synchronous in-flight guards and release in finally', () => {
  for(const path of ['components/SpmWorkspace.tsx','components/PatientSafetyWorkspace.tsx']){
    const source=read(path)
    assert.match(source,/const saveInFlight = useRef\(false\)/)
    assert.equal((source.match(/saveInFlight.current = true; setSaving\(true\)/g)||[]).length,3,path)
    assert.equal((source.match(/saveInFlight.current = false; setSaving\(false\)/g)||[]).length,3,path)
  }
  const safety=read('components/PatientSafetyWorkspace.tsx')
  assert.match(safety,/const closeForm = \(force = false\) => \{\s*if \(saving \|\| saveInFlight.current\) return/)
  assert.match(safety,/aria-label="Tutup formulir" disabled=\{saving\}/)
  const spm=read('components/SpmWorkspace.tsx')
  assert.match(spm,/event.target===event.currentTarget&&!saving&&!saveInFlight.current/)
  assert.match(spm,/disabled=\{saving\} onClick=\{\(\) => \{if\(!saveInFlight.current\)setConfiguring\(null\)\}\}/)
})

test('staff edit preserves unsaved work and blocks concurrent operations', () => {
  const source=read('components/StaffDirectoryWorkspace.tsx')
  assert.match(source,/const writeInFlight = useRef\(false\)/)
  assert.match(source,/changed && !\(await aurekaConfirm/)
  assert.match(source,/<fieldset className="sdEditGrid" disabled=\{busy\}/)
  assert.equal((source.match(/writeInFlight.current = true; setBusy\(true\)/g)||[]).length,3)
  assert.equal((source.match(/writeInFlight.current = false; setBusy\(false\)/g)||[]).length,3)
})

test('shared workbook importer serializes operations and distinguishes unconfirmed commit', () => {
  const source=read('components/QualityWorkbookImportPanel.tsx')
  const dialog=read('components/UnitMappedWorkbookDialog.tsx')
  assert.match(source,/if \(operationInFlight.current\) return false/)
  assert.match(source,/operationInFlight.current = false; setBusy\(false\)/)
  assert.match(source,/beginOperation\('Menyiapkan batch impor…'\)/)
  assert.match(source,/commitStarted = true\s*const \{ data: committed/)
  assert.match(source,/Status commit belum dapat dikonfirmasi/)
  assert.match(dialog,/closeDisabled=\{busy\}/)
  assert.match(dialog,/if\(!busyRef.current\)onClose\(\)/)
})
