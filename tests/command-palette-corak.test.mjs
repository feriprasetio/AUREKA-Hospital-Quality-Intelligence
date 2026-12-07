import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('one launcher, local record filtering and permission-filtered module search remain separate scopes',()=>{
 const home=read('components/HomeClient.tsx'),palette=read('components/navigation/ArcticQuickNavigation.tsx')
 assert.equal((home.match(/<ArcticQuickNavigation /g)||[]).length,1)
 assert.doesNotMatch(home,/phoneSearchButton|phoneModuleButton/)
 assert.match(palette,/aria-keyshortcuts="Control\+K Meta\+K"/)
 assert.match(palette,/scope==='data'\?renderData\(close\)/)
 assert.match(palette,/searchVisibleDestinations\(groups,query\)/)
 assert.match(home,/aureka:workspace-search/)
 assert.match(home,/renderData=\{close=>/)
})
test('lightweight inert ornament and queue segments do not change data semantics',()=>{
 const svg=read('components/ui/CorakInsang.tsx'),css=read('app/aureka-dashboard.css'),canvas=read('app/aureka-canvas-preferences.css')
 assert.match(svg,/aria-hidden="true" focusable="false"/)
 assert.doesNotMatch(svg,/<image|<filter|<script/)
 assert.match(css,/\.adActionFilters\{display:inline-flex;flex-wrap:nowrap/)
 assert.match(css,/white-space:nowrap/)
 assert.match(css,/\.adActionFilterScroll\{[^}]*overflow-x:auto/)
 assert.match(css,/\.corakInsangKpi\{display:block;[^}]*opacity:0\.04;pointer-events:none/)
 assert.match(canvas,/\.corakInsangTopbar\{[^}]*opacity:0\.04;pointer-events:none/)
 assert.match(read('app/aureka-global.css'),/background:var\(--theme-brass\);transform:rotate\(45deg\)/)
})
