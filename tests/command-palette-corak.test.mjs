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

test('active brass marker cannot take layout space away from compact sidebar icons',()=>{
 const css=read('app/aureka-global.css')
 assert.doesNotMatch(css,/\.spatialNavigation :is\(\.arcticCategoryStrip,\.spatialChildren,\.spatialQuickDock,\.arcticExecutiveDestinations\)/)
 assert.match(css,/\.spatialCategoryNode>button\[aria-current="true"\]::after\{[^}]*position:absolute;[^}]*inset-block-start:4px;inset-inline-end:4px;[^}]*pointer-events:none;/)
 assert.match(css,/\.spatialNavigation\[data-mode="compact"\] \.spatialCategoryNode>button\{[^}]*width:44px;min-width:44px;max-width:44px;height:44px;min-height:44px;padding:0;gap:0;justify-content:center;/)
 assert.match(css,/\.spatialCategoryNode>button>\.spatialGlyph\{display:block;width:20px;height:20px;flex:0 0 20px;/)
 assert.match(css,/\.spatialNavigation\[data-mode="compact"\] \.arcticCategoryStrip\{[^}]*scrollbar-width:none;/)
})
