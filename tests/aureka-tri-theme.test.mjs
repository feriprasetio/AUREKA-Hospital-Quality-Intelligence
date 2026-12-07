import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {AUREKA_THEMES,THEME_BOOTSTRAP,readAurekaTheme,applyAurekaTheme,modeForTheme,parseAurekaTheme} from '../lib/ui/aureka-theme.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const storage=(values={})=>({getItem:key=>values[key]??null})
test('persisted theme and pre-paint bootstrap agree for valid, invalid and legacy storage',()=>{
 for(const values of [{},{'aureka-theme':'solid','aureka-mode':'gelap'},{'aureka-theme':'bad','aureka-mode':'gelap'},...AUREKA_THEMES.map(t=>({'aureka-theme':t,'aureka-mode':t==='velvet-onyx'?'terang':'gelap'}))]){
   const expected=readAurekaTheme(storage(values)),root={dataset:{}}
   runInNewContext(THEME_BOOTSTRAP,{localStorage:storage(values),document:{documentElement:root}})
   assert.equal(root.dataset.theme,expected)
   assert.equal(root.dataset.mode,modeForTheme(expected))
   assert.equal(applyAurekaTheme(expected,root),expected)
 }
 assert.equal(readAurekaTheme({getItem(){throw Error('denied')}}),'porcelain')
 assert.equal(parseAurekaTheme('url(evil)'),null)
 assert.doesNotMatch(read('components/HomeClient.tsx'),/dataset\.theme='solid'|removeItem\('aureka-theme'\)/)
 assert.match(read('app/layout.tsx'),/__html: THEME_BOOTSTRAP/)
})
test('exact material palette and readable paired foreground/background',()=>{
 const css=read('app/design-tokens.css')
 const luminance=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0)
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05)
 const expected={"porcelain":"#f7f8fa #ffffff #f1f4f8 #e2e8f0 #0f1419 #334155 #475569 #133c33 #e8f1ee #ffffff #b08d57 #0f1917 #172421 #243531 #f8fafc #a3b3af #0f766e #b91c1c","warm-silk":"#faf9f6 #ffffff #f4f2ed #e6e2d8 #1c1b18 #444038 #57534a #23423a #ebf0ee #ffffff #a68652 #191816 #24221f #33302c #faf9f6 #a8a296 #115e59 #991b1b","velvet-onyx":"#0b0c0e #131518 #191c20 #22252b #f4f4f6 #cbd5e1 #94a3b8 #34d399 #152924 #081210 #c8a96e #08090b #111317 #1f2229 #f4f4f6 #9ca3af #2dd4bf #fca5a5"},keys=["canvas-bg","surface","surface-subtle","border","text-primary","text-secondary","text-muted","accent","accent-soft","accent-contrast","brass","topbar-bg","topbar-surface","topbar-border","topbar-text","topbar-muted","status-ok","status-warn"]
 for(const t of AUREKA_THEMES){
   const at=css.indexOf('[data-theme="'+t+'"]'),block=css.slice(at,css.indexOf('}',at))
   const tokens=Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(x=>[x[1],x[2]]))
   assert.deepEqual(keys.map(k=>tokens[k]),expected[t].split(' '))
   for(const [fg,bg] of [['text-primary','canvas-bg'],['text-secondary','surface'],['text-muted','surface-subtle'],['accent-contrast','accent'],['topbar-text','topbar-bg'],['topbar-muted','topbar-surface']])assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,t+': '+fg+' on '+bg)
 }
})
