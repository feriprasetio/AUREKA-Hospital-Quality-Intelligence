import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('header contains direct record input, module shortcut and dedicated appearance control', () => {
  const home = read('components/HomeClient.tsx')
  const start = home.indexOf('<header className="workspaceHeaderBar">')
  const header = home.slice(start, home.indexOf('</header>', start))
  assert.match(header, /id="spatial-navigation-toggle"/)
  assert.match(header, /id="spatial-settings-trigger"/)
  assert.match(header, /<ArcticQuickNavigation groups=\{visibleSidebarDomains\}/)
  assert.match(header, /className="workspaceGlobalSearch"/)
  assert.doesNotMatch(header, /workspaceScopeControl|<CommandPalette/)
  assert.match(header, /className="materialMobileUnit"/)
  assert.match(home, /const workspaceScopeControl=<div className="workspaceContext"/)
  assert.match(home, /<div className="spatialWorkspaceContext">[\s\S]*?\{!spatialPhone&&workspaceScopeControl\}/)
})

test('header layout prevents overlap on desktop and narrow screens', () => {
  const css = read('app/aureka-navigation-repair.css')
  const acrylic = read('app/aureka-acrylic-navigation-polish.css')
  const bundle = read('app/aureka-global.css')
  assert.ok(bundle.includes("@import './aureka-navigation-repair.css';"))
  assert.ok(bundle.includes("@import './aureka-acrylic-navigation-polish.css';") && bundle.indexOf("@import './aureka-acrylic-navigation-polish.css';") < bundle.indexOf("@import './aureka-layout-integrity.css';"))
  assert.ok(acrylic.includes('.workspaceSidebarMenuButton svg path'))
  assert.ok(acrylic.includes('stroke: currentColor !important'))
  assert.ok(css.includes('.sidebarDomainTrigger'))
  assert.ok(css.includes('.sidebarDomainItems'))
  assert.ok(css.includes('.sidebarDomainItem.active'))
  assert.match(css, /\.workspaceHeaderBar\s*\{[\s\S]*display: flex !important;[\s\S]*flex-wrap: nowrap !important/)
  assert.match(css, /\.workspaceSidebarMenuButton\s*\{\s*order: 0 !important/)
  assert.match(css, /\.workspaceContext\s*\{\s*order: 1 !important/)
  assert.match(css, /\.workspaceGlobalSearch\s*\{\s*order: 3 !important/)
  assert.match(css, /\.workspaceHeaderBar > \.workspaceNaraButton\s*\{ order: 4 !important; \}/)
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.workspaceGlobalSearch\s*\{[\s\S]*min-width: 64px !important/)
})

test('sidebar redesign retains desktop and mobile navigation behavior', () => {
  const css = read('app/aureka-navigation-repair.css')
  assert.match(css, /grid-template-columns: 264px minmax\(0, 1fr\) !important/)
  assert.match(css, /\.sidebarDomainNav\s*\{[\s\S]*display: flex !important/)
  assert.match(css, /\.sidebarIsCollapsed\s*\{\s*grid-template-columns: 76px minmax\(0, 1fr\) !important/)
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*display: block !important;[\s\S]*\.sidebar\.mobileOpen/)
})

test('mobile spatial navigation uses one authorized registry without a duplicate drawer or dock', () => {
  const home = read('components/HomeClient.tsx')
  const spatial = read('components/navigation/ArcticCategoryNavigation.tsx')
  const css = read('app/aureka-global.css')
  assert.match(home, /<ArcticCategoryNavigation spatial=\{spatial\} spatialMode=\{spatialMode\} groups=\{visibleSidebarDomains\}/)
  assert.doesNotMatch(home, /useAccessibleSidebar|workspaceNativeNavigation|aureka-primary-sidebar|changeArcticNavigation/)
  assert.match(home, /id="spatial-navigation-toggle"/)
  assert.match(home, /id="spatial-settings-trigger"/)
  assert.match(spatial, /available=groups\.filter/)
  assert.match(spatial, /allowedContinuumPins\(pins,canOpenWorkspace\)/)
  assert.match(spatial, /className="spatialQuickDock"/)
  assert.match(css, /--spatial-nav-height/)
  assert.match(css, /safe-area-inset-bottom/)
  assert.match(css, /@media\(max-width:720px\)/)
})


test('workspace account identity has no generated initials and always renders the complete display name', () => {
  const home = read('components/HomeClient.tsx')
  const settings = read('components/GeneralSettings.tsx')
  const headerStart = home.indexOf('<header className="workspaceHeaderBar">')
  const headerEnd = home.indexOf('</header>', headerStart)
  const header = home.slice(headerStart, headerEnd)
  assert.doesNotMatch(home, /const initials=/)
  assert.doesNotMatch(header, /workspaceHeaderAvatar|initials\(/)
  assert.match(header, /workspaceHeaderProfileText"><b>\{profile\?\.full_name\|\|user\?\.email\|\|'Pengguna'\}<\/b>/)
  assert.doesNotMatch(settings, /className="stAvatar(?: lg)?"/)
  assert.doesNotMatch(settings, /slice\(0, 2\)\.map\(w => w\[0\]\)/)
})

test('final workspace header has full-name wrapping and explicit tablet/mobile grid layouts', () => {
  const css = read('app/aureka-acrylic-navigation-polish.css')
  const finalShell = css.slice(css.indexOf('Final workspace shell correction'))
  assert.match(finalShell, /workspaceHeaderProfileText b,[\s\S]*white-space: normal !important/)
  assert.match(finalShell, /text-overflow: clip !important/)
  assert.match(finalShell, /@media \(min-width: 721px\) and \(max-width: 860px\)/)
  assert.match(finalShell, /grid-template-areas:[\s\S]*"menu context nara inbox theme bell profile"/)
  assert.match(finalShell, /@media \(max-width: 720px\)/)
  assert.match(finalShell, /"profile profile nara inbox \."/)
  assert.match(finalShell, /workspaceFullscreenButton/)
  assert.match(finalShell, /Workspace content containment/)
})

test('narrow desktop breakpoint explicitly restores account text after legacy compact-header rules', () => {
  const css = read('app/aureka-acrylic-navigation-polish.css')
  const finalShell = css.slice(css.indexOf('Final workspace shell correction'))
  const tablet = finalShell.slice(finalShell.indexOf('@media (min-width: 861px) and (max-width: 1180px)'), finalShell.indexOf('/* Mobile:'))
  assert.match(tablet, /\.workspaceHeaderBar > \.workspaceHeaderProfile[\s\S]*flex: 0 1 auto !important/)
  assert.match(tablet, /\.workspaceHeaderProfileText[\s\S]*display: grid !important/)
  assert.match(tablet, /\.workspaceHeaderProfileText[\s\S]*width: 170px !important/)
})


test('721–860px tablet header restores profile text hidden by the legacy 1180px compact rule', () => {
  const desk = read('app/workspace-desk.css')
  const css = read('app/aureka-acrylic-navigation-polish.css')
  const compact = desk.slice(desk.indexOf('@media (max-width: 1180px)'), desk.indexOf('@media (min-width: 721px) and (max-width: 900px)'))
  const tablet = css.slice(css.indexOf('@media (min-width: 721px) and (max-width: 860px)'), css.indexOf('@media (min-width: 861px) and (max-width: 1180px)'))
  assert.match(compact, /\.workspaceHeaderProfileText \{ display: none !important; \}/)
  assert.match(tablet, /\.workspaceHeaderProfileText \{[\s\S]*display: grid !important/)
  assert.match(tablet, /grid-area: profile !important/)
})


test('text-only account identity maintains readable contrast in dark mode', () => {
  const css = read('app/aureka-acrylic-navigation-polish.css')
  const dark = css.slice(css.lastIndexOf('Dark-mode contrast for the text-only account identity'))
  assert.match(dark, /data-mode="gelap"[\s\S]*workspaceHeaderProfileText b[\s\S]*color: #e6eef8 !important/)
  assert.match(dark, /data-mode="gelap"[\s\S]*workspaceHeaderProfileText small[\s\S]*color: #b8c5d4 !important/)
})


test('sidebar domain names wrap fully and use a restrained Arctic neutral active state', () => {
  const css = read('app/aureka-acrylic-navigation-polish.css')
  const finalSidebar = css.slice(css.indexOf('Sidebar domain rail: neutral Arctic slate'))
  assert.match(finalSidebar, /--aureka-acrylic-active: #e5ebf0/)
  assert.match(finalSidebar, /--aureka-acrylic-primary: #0f2a44/)
  assert.match(finalSidebar, /\.sidebarDomainTrigger > span \{[\s\S]*white-space: normal !important/)
  assert.match(finalSidebar, /text-overflow: clip !important/)
  assert.match(finalSidebar, /overflow-wrap: normal !important/)
  assert.match(finalSidebar, /\.sidebarDomainItem\.active \{[\s\S]*border-left: 3px solid #16507a !important/)
  assert.match(finalSidebar, /data-mode="gelap"[\s\S]*\.sidebarDomainTrigger/)
  assert.doesNotMatch(finalSidebar, /sidebarDomainTrigger > span \{[\s\S]{0,300}white-space: nowrap !important/)
})

test('sidebar long labels do not force the domain trigger into a single-line ellipsis', () => {
  const repair = read('app/aureka-navigation-repair.css')
  const finalSidebar = read('app/aureka-acrylic-navigation-polish.css').slice(
    read('app/aureka-acrylic-navigation-polish.css').indexOf('Sidebar domain rail: neutral Arctic slate')
  )
  assert.match(repair, /\.sidebarDomainTrigger > span \{[\s\S]*text-overflow: ellipsis !important/)
  assert.match(finalSidebar, /\.sidebarDomainTrigger > span \{[\s\S]*overflow: visible !important;[\s\S]*white-space: normal !important/)
  assert.match(finalSidebar, /\.sidebarDomainTrigger \{[\s\S]*min-height: 46px !important/)
})
