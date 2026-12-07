import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {AUREKA_THEMES,AUREKA_APPEARANCES,THEME_BOOTSTRAP,readAurekaTheme,readAurekaAppearance,applyAurekaTheme,modeForTheme,parseAurekaTheme} from '../lib/ui/aureka-theme.ts'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const storage=(values={})=>({getItem:key=>values[key]??null})
test('pre-paint and runtime agree across families, modes, system and legacy preferences',()=>{
 for(const values of [{},{'aureka-theme':'solid','aureka-mode':'gelap'},{'aureka-theme':'bad'},{'aureka-theme':'porcelain','aureka-mode':'gelap'},{'aureka-theme':'warm-silk'},{'aureka-theme':'velvet-onyx'},...AUREKA_THEMES.flatMap(t=>AUREKA_APPEARANCES.map(p=>({'aureka-theme':t,'aureka-mode-preference':p})))])for(const dark of [false,true]){
   const expected=readAurekaTheme(storage(values)),appearance=readAurekaAppearance(storage(values)),root={dataset:{}}
   runInNewContext(THEME_BOOTSTRAP,{localStorage:storage(values),matchMedia:()=>({matches:dark}),document:{documentElement:root}})
   assert.equal(root.dataset.theme,expected)
   assert.equal(root.dataset.appearance,appearance)
   assert.equal(root.dataset.mode,modeForTheme(expected,appearance,dark))
   const runtime={dataset:{}}
   assert.equal(applyAurekaTheme(expected,runtime,appearance,dark),expected)
   assert.deepEqual(runtime.dataset,{...root.dataset})
 }
 assert.equal(readAurekaTheme({getItem(){throw Error('denied')}}),'alkadrie')
 assert.equal(parseAurekaTheme('url(evil)'),null)
 assert.equal(readAurekaTheme(storage({'aureka-theme':'warm-silk'})),'minimalis')
 assert.equal(readAurekaTheme(storage({'aureka-theme':'velvet-onyx'})),'modern')
 assert.equal(readAurekaAppearance(storage({'aureka-theme':'velvet-onyx'})),'gelap')
 assert.doesNotMatch(read('components/HomeClient.tsx'),/dataset\.theme='solid'|removeItem\('aureka-theme'\)/)
 assert.match(read('app/layout.tsx'),/__html: THEME_BOOTSTRAP/)
})
test('all six palettes retain paired foreground/background contrast',()=>{
 const css=read('app/design-tokens.css')
 const luminance=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0)
 const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05)
 const expected={"alkadrie-terang":"#f7faf8 #ffffff #edf5ef #dce7df #142019 #33473a #506359 #087a3c #e7f5eb #ffffff #ffc810 #ffffff #edf5ef #dce7df #142019 #506359 #087a3c #b91c1c","alkadrie-gelap":"#0b1410 #14201a #1b2b22 #2d4035 #eff8f1 #c3d8cb #a0b5a6 #4ade80 #183525 #10261a #ffc810 #14201a #1b2b22 #2d4035 #eff8f1 #a0b5a6 #4ade80 #fca5a5","minimalis-terang":"#ffffff #ffffff #f4f4f5 #e4e4e7 #18181b #3f3f46 #62626b #18181b #f4f4f5 #ffffff #71717a #ffffff #ffffff #e4e4e7 #18181b #62626b #087a3c #b91c1c","minimalis-gelap":"#09090b #141416 #222225 #34343a #f4f4f5 #d4d4d8 #a1a1aa #f4f4f5 #27272a #18181b #a1a1aa #141416 #222225 #34343a #f4f4f5 #a1a1aa #4ade80 #fca5a5","modern-terang":"#f3f6fb #ffffff #e9eff7 #d9e2ef #101d31 #34475f #52637a #163c6b #e5eefb #ffffff #3979c9 #10223d #1a3457 #345071 #f3f7ff #bdcde3 #087a3c #b91c1c","modern-gelap":"#0a1120 #121e31 #1b2a41 #2e405d #eef4ff #c3d2e8 #9cadc4 #93bbff #233d65 #10223d #60a5fa #0d182b #172841 #2e405d #eef4ff #9cadc4 #4ade80 #fca5a5"},keys=["canvas-bg","surface","surface-subtle","border","text-primary","text-secondary","text-muted","accent","accent-soft","accent-contrast","brass","topbar-bg","topbar-surface","topbar-border","topbar-text","topbar-muted","status-ok","status-warn"]
 for(const t of AUREKA_THEMES)for(const mode of ['terang','gelap']){
   const at=css.indexOf('[data-theme="'+t+'"][data-mode="'+mode+'"]'),block=css.slice(at,css.indexOf('}',at))
   const tokens=Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/g)].map(x=>[x[1],x[2]]))
   assert.deepEqual(keys.map(k=>tokens[k]),expected[t+'-'+mode].split(' '))
   for(const [fg,bg] of [['text-primary','canvas-bg'],['text-secondary','surface'],['text-muted','surface-subtle'],['accent-contrast','accent'],['topbar-text','topbar-bg'],['topbar-muted','topbar-surface'],['status-ok','canvas-bg'],['status-warn','canvas-bg']])assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,t+'/'+mode+': '+fg+' on '+bg)
 }
})
