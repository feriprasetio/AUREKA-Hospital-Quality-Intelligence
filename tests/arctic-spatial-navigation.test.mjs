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
 assert.match(home,/onSpatialChange=\{updateSpatial\}/)
 assert.match(nav,/category\.items\.map/)
 assert.match(nav,/group\.items\.map/)
 assert.match(nav,/SPATIAL_POSITIONS\.map/)
 assert.match(nav,/SPATIAL_MODES\.map/)
 assert.match(nav,/ResizeObserver/)
})
