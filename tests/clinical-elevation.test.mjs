import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const lum=h=>h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05)
test('six structured-shell variants have accessible primary action, focus and badge pairs',()=>{
 const css=read('app/design-tokens.css')
 for(const family of ['alkadrie','minimalis','modern'])for(const mode of ['terang','gelap']){
  const start=css.indexOf(':root[data-theme="'+family+'"][data-mode="'+mode+'"] {')
  assert.ok(start>=0)
  const block=css.slice(start,css.indexOf('}',start))
  const tokens=Object.fromEntries([...block.matchAll(/--clinical-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(x=>[x[1],x[2]]))
  assert.ok(ratio(tokens.primary,tokens['on-primary'])>=4.5)
  assert.ok(ratio(tokens['badge-ink'],tokens['badge-bg'])>=4.5)
  assert.ok(ratio(tokens.focus,tokens.field)>=3)
  assert.notEqual(tokens.canvas,tokens.surface)
  assert.notEqual(tokens.rail,tokens.canvas)
 }
})
test('surface policy excludes NARA and preserves semantic zero and missing values',()=>{
 const css=read('app/aureka-canvas-preferences.css'),ui=read('components/governance/InfographicsDashboard.tsx')
 assert.match(css,/\.moduleEnter:not\(\[data-workspace-container="nara"\]\)/)
 assert.match(css,/background:transparent!important;\s*border:0!important;\s*border-block-start:2\.5px solid var\(--clinical-edge\)/)
 assert.match(css,/--arctic-nav-paint:var\(--clinical-rail\)/)
 assert.match(css,/data-kpi-tone="attention"/)
 assert.match(ui,/!known\|\|Number\(value\)===0\?'neutral':tone/)
 assert.match(ui,/known\?fmt\(value\):'Belum tersedia'/)
})
