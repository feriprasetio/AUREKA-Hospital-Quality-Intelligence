import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('single spatial header separates scope from search and always exposes appearance', () => {
  const home = read('components/HomeClient.tsx')
  const workspace = home.slice(home.indexOf("if(view==='workspace')"))
  assert.match(home, /<ArcticCategoryNavigation spatial=\{spatial\} spatialMode=\{spatialMode\} groups=\{visibleSidebarDomains\}/)
  assert.doesNotMatch(home, /useAccessibleSidebar|workspaceNativeNavigation|aureka-primary-sidebar|changeArcticNavigation/)
  assert.match(home, /id="spatial-navigation-toggle"/)
  assert.match(home, /id="spatial-settings-trigger"/)
  assert.match(workspace, /className="workspaceGlobalSearch"/)
  assert.match(workspace, /className="spatialWorkspaceContext">[\s\S]*?\{!spatialPhone&&workspaceScopeControl\}/)
  assert.match(workspace, /className="materialMobileUnit"/)
  assert.doesNotMatch(workspace, /className="sidebarToggle"|className="mobileSidebarClose"|<CommandPalette/)
})

test('Arktik acrylic sidebar uses the six-domain rail with responsive header spacing', () => {
  const css = read('app/aureka-navigation-repair.css')
  assert.ok(css.includes('grid-template-columns: 264px minmax(0, 1fr) !important'))
  assert.ok(css.includes('.sidebarDomainNav'))
  assert.ok(css.includes('.sidebarDomainTrigger'))
  assert.ok(css.includes('.sidebarDomainItem.active'))
  assert.ok(css.includes('.workspaceSidebarMenuButton'))
  assert.ok(css.includes('.workspaceContext'))
  assert.ok(css.includes('.workspaceGlobalSearch'))
  assert.ok(css.includes('@media (max-width: 720px)'))
})
