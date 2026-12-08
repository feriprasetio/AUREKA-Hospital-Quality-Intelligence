import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {hasLocalIncidentDraft, IKP_DRAFT_TTL} from '../lib/ui/mobile-material.ts'

const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8')
const storage = entries => ({length:Object.keys(entries).length,key:i=>Object.keys(entries)[i]??null,getItem:k=>entries[k]??null})
test('mobile draft indicator is account-scoped, expiring and tolerant of corrupt storage',()=>{
  const now = 1700000000000
  const entry = savedAt => JSON.stringify({savedAt})
  assert.equal(hasLocalIncidentDraft(storage({'aureka-ikp-draft:another:new':entry(now)}),'self',now),false)
  assert.equal(hasLocalIncidentDraft(storage({'aureka-ikp-draft:self:new':entry(now-IKP_DRAFT_TTL-1)}),'self',now),false)
  assert.equal(hasLocalIncidentDraft(storage({'aureka-ikp-draft:self:new':'invalid','aureka-ikp-draft:self:2':entry(now-1)}),'self',now),true)
  assert.equal(hasLocalIncidentDraft(storage({'aureka-ikp-draft:self:new':entry(now+1)}),'self',now),false)
  assert.equal(hasLocalIncidentDraft(storage({'aureka-ikp-draft:self:new':entry(now)}),'',now),false)
})
test('mobile shell uses the canonical access checks and token contract',()=>{
  const home=read('components/HomeClient.tsx'),nav=read('components/navigation/MobileMaterialNavigation.tsx'),css=read('app/aureka-canvas-preferences.css')
  assert.match(home,/phoneMedia=window.matchMedia\('\(max-width:768px\)'\)/)
  assert.match(home,/<MobileMaterialNavigation[^\n]*canOpen=\{canOpenContinuumWorkspace\}/)
  assert.match(nav,/tabs.filter\(tab => tab.module === 'home' \|\| canOpen\(tab\)\)/)
  assert.match(nav,/onNavigate\(module, section\)/)
  assert.match(nav,/parseSafetySnapshot\(result.data, year\)/)
  assert.match(css,/height: calc\(76px \+ env\(safe-area-inset-bottom\)\)/)
  assert.match(css,/background: var\(--accent\)/)
  assert.match(css,/color: var\(--accent-contrast\)/)
})
test('edge-to-edge viewport and live theme color do not disable zoom',()=>{
  assert.match(read('app/layout.tsx'),/viewportFit: 'cover'/)
  const chrome=read('components/layout/MobileThemeColor.tsx')
  assert.match(chrome,/getPropertyValue\('--topbar-bg'\)/)
  assert.match(chrome,/attributeFilter: \['data-theme', 'data-mode'\]/)
  assert.match(chrome,/restore\(\)/)
})
