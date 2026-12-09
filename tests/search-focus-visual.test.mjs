import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../app/aureka-canvas-preferences.css', import.meta.url), 'utf8')
const home = readFileSync(new URL('../components/HomeClient.tsx', import.meta.url), 'utf8')

test('global header search keeps a single integrated focus treatment', () => {
  assert.match(css, /\.workspaceGlobalSearch:focus-within\s*\{\s*outline:\s*none\s*!important/)
  assert.match(css, /\.workspaceGlobalSearch\s*>\s*input\[type="search"\]:is\(:focus, :focus-visible\)\s*\{\s*outline:\s*none\s*!important/)
  assert.match(css, /border:\s*2px solid var\(--aureka-color-information/)
  assert.match(css, /@media \(forced-colors: active\)/)
  assert.match(home, /id="workspaceGlobalSearchInput"/)
  assert.match(home, /role=\{patientDirectoryActive\?undefined:"combobox"\}/)
  assert.match(home, /aria-controls=\{!patientDirectoryActive&&globalSearch\.trim\(\)/)
  assert.match(home, /onChange=\{e=>dispatchWorkspaceSearch\(e\.target\.value\)\}/)
})


test('spatial header gives brand and input distinct shrink-safe grid tracks',()=>{
 const bundle=readFileSync(new URL('../app/aureka-global.css',import.meta.url),'utf8')
 assert.match(bundle,/grid-template-columns:minmax\(270px,max-content\) minmax\(0,1fr\)/)
 assert.match(bundle,/\.spatialBrandGroup \.arcticWordmark\{display:block!important;flex:1 1 auto;min-width:0;max-width:100%;overflow:hidden/)
 assert.match(bundle,/\.workspaceGlobalSearch\[data-open="true"\]\{display:flex!important/)
 assert.match(bundle,/\.workspaceGlobalSearch>input\[type="search"\]\{flex:1 1 0!important;width:0!important;min-width:0!important/)
})

test('palette data panel isolates keyboard navigation and the shared modal handles Escape',()=>{
 assert.match(home,/className="commandDataPanel" onKeyDown=\{event=>\{/)
 assert.match(home,/if\(!event\.currentTarget\.contains\(event\.target as Node\)\)return/)
 assert.match(home,/onClick=\{close\}>Terapkan filter/)
})
