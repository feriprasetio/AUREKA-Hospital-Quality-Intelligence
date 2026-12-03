import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('patient filters use a wrapping toolbar and labels above inputs', () => {
  const css = read('app/aureka-user-experience.css')
  assert.match(read('app/aureka-global.css'), /@import '\.\/aureka-user-experience\.css'/)
  assert.match(css, /\.prFilters\s*\{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*gap: 12px;/s)
  assert.match(css, /\.prFilters > label\s*\{[^}]*display: grid;[^}]*gap: 6px;/s)
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*min-height: 44px/)
  assert.match(css, /\.prTableWrap:not\(\.workspaceTableViewport\)\s*\{[^}]*overflow-x: auto/s)
})
test('patient analytics keeps actions, explains data on demand and preserves visible provisional warning', () => {
  const analytics=read('components/patient-registry/PatientMedicalRecordsAnalytics.tsx')
  const mix=read('components/patient-registry/HistoricalClinicalIntelligence.tsx')
  const pattern=read('components/patient-registry/PatientCarePatternPanel.tsx')
  assert.match(analytics, /className="prFilterActions"/)
  assert.match(analytics, /onClick=\{onOpenPatterns\}/)
  assert.match(analytics, /onClick=\{onBack\}/)
  assert.match(analytics, /<summary>Cara membaca angka<\/summary>/)
  assert.doesNotMatch(analytics, /Analisis longitudinal|grain patient_episode/)
  assert.match(mix, /<b>Data sementara\.<\/b>/)
  assert.match(pattern, /<b>Data sementara\.<\/b>/)
  assert.match(pattern, /bukan hasil resmi OPPE/)
})
