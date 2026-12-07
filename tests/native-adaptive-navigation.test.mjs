import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('phone, tablet and desktop use the same authorized spatial navigation', () => {
  const home = read('components/HomeClient.tsx')
  const spatial = read('components/navigation/ArcticCategoryNavigation.tsx')
  const css = read('app/aureka-global.css')
  assert.match(home, /<ArcticCategoryNavigation spatial=\{spatial\} spatialMode=\{spatialMode\} groups=\{visibleSidebarDomains\}/)
  assert.doesNotMatch(home, /useAccessibleSidebar|workspaceNativeNavigation|aureka-primary-sidebar|changeArcticNavigation/)
  assert.match(home, /id="spatial-navigation-toggle"/)
  assert.match(home, /id="spatial-settings-trigger"/)
  assert.match(spatial, /available=groups\.filter/)
  assert.match(spatial, /group\.items\.map/)
  assert.match(css, /\[data-spatial-position="left"\]/)
  assert.match(css, /\[data-spatial-position="right"\]/)
  assert.match(css, /\[data-spatial-position="bottom"\]/)
  assert.match(css, /\[data-spatial-position="top"\]/)
})

test('spatial bottom dock reserves its own space, respects safe area and has readable targets', () => {
 const css=read('app/aureka-global.css')
 const nav=read('components/navigation/ArcticCategoryNavigation.tsx')
 assert.match(nav,/ResizeObserver/)
 assert.match(css,/--spatial-nav-height/)
 assert.match(css,/safe-area-inset-bottom/)
 assert.match(css,/\.spatialQuickDock button\{width:44px;height:44px/)
 assert.match(nav,/aria-label=\{group\.label\}/)
})

test('blocking workspace editors portal to body and use the high dialog layer', () => {
  const names = [
    ['components/OppeAuditWorkspace.tsx','oppeModalBackdrop'],
    ['components/StaffDirectoryWorkspace.tsx','sdEditBackdrop'],
    ['components/ClinicalPathwayWorkspace.tsx','cpBuilderOverlay'],
    ['components/governance/SecretariatWorkspace.tsx','secModalBackdrop'],
    ['components/SpmWorkspace.tsx','spmOverlay'],
  ]
  for (const [path, cls] of names) {
    const content = read(path)
    assert.match(content, /createPortal\(/, path)
    assert.match(content, /document\.body/, path)
    assert.ok(content.includes(cls), path)
  }
  const clinical = read('components/ClinicalPathwayWorkspace.tsx')
  assert.match(clinical, /builderDialogRef = useAccessibleDialog/)
  assert.ok(clinical.indexOf('builderDialogRef = useAccessibleDialog') < clinical.indexOf('if (loading) return <div className="cpRoot"'), 'dialog hooks must precede early loading return')
  assert.match(read('components/SpmWorkspace.tsx'), /editDialogRef = useAccessibleDialog/)
  assert.match(read('components/SpmWorkspace.tsx'), /configDialogRef = useAccessibleDialog/)
  assert.match(read('app/typography.css'), /:is\(\.workspaceRoot, \.spmPortal\) \.spmWorkspace/)
  const tokens = read('app/design-tokens.css')
  const elevation = Number(tokens.match(/--aureka-z-dialog:\s*(\d+)/)?.[1])
  assert.ok(elevation > 2147483000)
  for(const sheet of ['app/aureka-global.css','app/typography.css']) {
    assert.match(read(sheet), /z-index:\s*var\(--aureka-z-dialog/,sheet)
  }
})

test('Arktik remains the only preferred skin and existing CSS cascade stays in canonical file', () => {
  const global = read('app/aureka-global.css')
  const design = read('DESIGN.md')
  assert.match(global, /@import '\.\/aureka-navigation-system\.css';/)
  assert.match(design, /tablet.*sidebar/)
  assert.match(design, /viewport ≤768px.*dock/)
  assert.match(design, /tablet >768px.*sidebar/)
  assert.doesNotMatch(global, /@import '\.\/native-overrides\.css'/)
})
