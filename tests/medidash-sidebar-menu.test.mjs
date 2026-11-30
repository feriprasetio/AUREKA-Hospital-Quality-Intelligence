import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('all viewport sizes use one spatial controller and keep the restore button visible',()=>{
 const home=read('components/HomeClient.tsx')
  assert.match(home, /<ArcticCategoryNavigation spatial=\{spatial\} spatialMode=\{spatialMode\} groups=\{visibleSidebarDomains\}/)
  assert.doesNotMatch(home, /useAccessibleSidebar|workspaceNativeNavigation|aureka-primary-sidebar|changeArcticNavigation/)
  assert.match(home, /id="spatial-navigation-toggle"/)
  assert.match(home, /id="spatial-settings-trigger"/)
 assert.match(home,/window\.matchMedia\('\(max-width:900px\)'\)/)
 assert.match(home,/cycleSpatialMode\(spatial\.mode\)/)
 assert.match(home,/<SpatialNavigationSettings[^\n]*effectiveMode=\{spatialMode\}/)
})
test('sidebar has independent scrolling and compact mode has accessible module names',()=>{
 const css=read('app/aureka-global.css')
 const nav=read('components/navigation/ArcticCategoryNavigation.tsx')
 assert.match(css,/\.spatialNavigation \.arcticCategoryStrip\{flex-direction:column;align-items:stretch;overflow-x:hidden;overflow-y:auto/)
 assert.match(css,/\[data-spatial-mode="compact"\]\{--spatial-width:64px/)
 assert.match(nav,/aria-label=\{group\.label\}/)
 assert.match(nav,/event\.key==='Escape'/)
})
