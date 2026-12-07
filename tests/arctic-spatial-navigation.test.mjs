import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {SPATIAL_POSITIONS,SPATIAL_MODES,DEFAULT_SPATIAL,parseSpatialPreferences,readSpatialPreferences,cycleSpatialMode,effectiveSpatialMode} from '../lib/ui/spatial-navigation.ts'
test('all twelve spatial combinations survive validation and storage',()=>{
 for(const position of SPATIAL_POSITIONS)for(const mode of SPATIAL_MODES){
  const p={position,mode,dock:true}
  assert.deepEqual(parseSpatialPreferences(p),p)
  assert.deepEqual(readSpatialPreferences({getItem:()=>JSON.stringify(p)}),p)
  assert.equal(effectiveSpatialMode(p,false),mode)
 }
})
test('defaults, corrupt storage, responsive rail and hidden recovery',()=>{
 assert.deepEqual(parseSpatialPreferences({position:'invalid',mode:'bad',dock:'true'}),DEFAULT_SPATIAL)
 assert.deepEqual(readSpatialPreferences({getItem:()=>'{'}),DEFAULT_SPATIAL)
 assert.deepEqual(readSpatialPreferences({getItem:()=>{throw Error('denied')}}),DEFAULT_SPATIAL)
 assert.equal(cycleSpatialMode('expanded'),'compact')
 assert.equal(cycleSpatialMode('compact'),'hidden')
 assert.equal(cycleSpatialMode('hidden'),'expanded')
 assert.equal(effectiveSpatialMode(DEFAULT_SPATIAL,true),'compact')
 assert.equal(effectiveSpatialMode({position:'right',mode:'expanded',dock:false},true),'compact')
 assert.equal(effectiveSpatialMode({position:'bottom',mode:'expanded',dock:false},true),'expanded')
})
test('single permission-filtered navigation and persistent restore control',()=>{
 const home=readFileSync(new URL('../components/HomeClient.tsx',import.meta.url),'utf8')
 const nav=readFileSync(new URL('../components/navigation/ArcticCategoryNavigation.tsx',import.meta.url),'utf8')
 assert.equal((home.match(/<ArcticCategoryNavigation /g)||[]).length,1)
 assert.match(home,/spatial-navigation-toggle/)
 assert.match(home,/<SpatialNavigationSettings[^\n]*onChange=\{updateSpatial\}/)
 assert.match(nav,/category\.items\.map/)
 assert.match(nav,/group\.items\.map/)
 const settings=readFileSync(new URL('../components/navigation/SpatialNavigationSettings.tsx',import.meta.url),'utf8')
 assert.match(settings,/SPATIAL_POSITIONS\.map/)
 assert.match(settings,/SPATIAL_MODES\.map/)
 assert.match(home,/url\.searchParams\.delete\('nav'\)/)
 assert.doesNotMatch(home,/useAccessibleSidebar|workspaceNativeNavigation|changeArcticNavigation/)
 assert.doesNotMatch(nav,/Layout lama|Opsi navigasi dan akun|⋯/)
 assert.match(home,/id="spatial-settings-trigger"/)
 assert.match(nav,/ResizeObserver/)
})

test('navigation feedback is portaled out of the rail and expires',()=>{
 const nav=readFileSync(new URL('../components/navigation/ArcticCategoryNavigation.tsx',import.meta.url),'utf8')
 const css=readFileSync(new URL('../app/aureka-global.css',import.meta.url),'utf8')
 assert.match(nav,/createPortal\(<div className="arcticNavigationToast"/)
 assert.match(nav,/document\.body\)\}/)
 assert.match(nav,/clearTimeout\(timer\)/)
 assert.doesNotMatch(nav,/<p role="status" className="arcticPinNotice"/)
 assert.match(css,/\.arcticNavigationToast\{position:fixed;/)
})

test('header and full appearance preferences share controls and live shell state',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const home=read('components/HomeClient.tsx'),settings=read('components/GeneralSettings.tsx'),nav=read('components/navigation/SpatialNavigationSettings.tsx')
 assert.match(nav,/export function SpatialAppearanceControls/)
 assert.match(nav,/<SpatialAppearanceControls \{\.\.\.controls\}/)
 assert.match(settings,/<SpatialAppearanceControls \{\.\.\.spatialAppearance\}/)
 assert.match(home,/spatialAppearance=\{\{spatial,effectiveMode:spatialMode,onChange:updateSpatial,previewEnabled:arcticPreview,onTogglePreview:changeArcticDataPreview\}\}/)
 assert.match(home,/navigateWorkspace\("settings","appearance"\)/)
 assert.match(settings,/<ThemeMaterialChoices\/>/)
 assert.match(settings,/<PreferenceExtras \/>/)
 assert.match(nav,/onChange\(DEFAULT_SPATIAL\)/)
 assert.match(nav,/onTogglePreview\(e.target.checked\)/)
})
