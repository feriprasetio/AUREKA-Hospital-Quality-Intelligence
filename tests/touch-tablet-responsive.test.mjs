import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DEFAULT_SPATIAL,effectiveSpatialMode} from '../lib/ui/spatial-navigation.ts'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('narrow viewport compacts only lateral expanded navigation, regardless of touch input',()=>{
 assert.equal(effectiveSpatialMode(DEFAULT_SPATIAL,true),'compact')
 assert.equal(effectiveSpatialMode(DEFAULT_SPATIAL,false),'expanded')
 assert.equal(effectiveSpatialMode({...DEFAULT_SPATIAL,position:'top'},true),'expanded')
 assert.equal(effectiveSpatialMode({...DEFAULT_SPATIAL,position:'right',mode:'hidden'},true),'hidden')
 const home=read('components/HomeClient.tsx')
 assert.match(home,/window\.matchMedia\('\(max-width:900px\)'\)/)
 assert.doesNotMatch(home,/TOUCH_DRAWER_MEDIA_QUERY|useAccessibleSidebar/)
})
test('all devices retain the selected position and shared navigation',()=>{
 const css=read('app/aureka-global.css')
 const home=read('components/HomeClient.tsx')
 assert.match(home,/data-spatial-position=\{spatial\.position\}/)
 assert.match(css,/\[data-spatial-position="left"\]/)
 assert.match(css,/\[data-spatial-position="right"\]/)
 assert.match(css,/\[data-spatial-position="top"\]/)
 assert.match(css,/\[data-spatial-position="bottom"\]/)
 assert.match(home,/id="spatial-navigation-toggle"/)
 assert.match(home,/id="spatial-settings-trigger"/)
})
