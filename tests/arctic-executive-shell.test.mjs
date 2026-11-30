import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('executive navigation keeps the authorized registry and direct destinations',()=>{
 const nav=read('components/navigation/ArcticCategoryNavigation.tsx')
 assert.match(nav,/arcticExecutiveCategoryList/)
 assert.match(nav,/arcticExecutiveDestinations/)
 assert.match(nav,/category\.items\.map/)
 assert.match(nav,/onSelect\(category\.id,item\)/)
 assert.match(nav,/disabled=\{item\.status==='planned'\}/)
 assert.match(nav,/event\.key==='Escape'/)
})
test('single command entry retains local record search and authorized module list',()=>{
 const home=read('components/HomeClient.tsx')
 const search=read('components/navigation/ArcticQuickNavigation.tsx')
 assert.match(home,/arcticExecutiveCommand/)
 assert.match(home,/<ArcticQuickNavigation groups=\{visibleSidebarDomains\}/)
 assert.match(home,/workspaceGlobalSearchInput/)
 assert.match(search,/onSearchData/)
 assert.match(search,/item\.status!=='planned'/)
 assert.match(search,/hasActiveDialog\(\)/)
})
test('executive styling is scoped, responsive and dark-mode aware',()=>{
 const css=read('app/aureka-global.css')
 assert.match(css,/--executive-navy:#142c40/)
 assert.match(css,/\[data-mode="gelap"\].*\[data-arctic-shell="continuum"\]/)
 assert.match(css,/arcticExecutiveMenuLayout/)
 assert.match(css,/prefers-reduced-motion:reduce/)
})
