import { existsSync, mkdirSync, copyFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const out=join(root,'public/quality-worker')
rmSync(out,{recursive:true,force:true})
mkdirSync(out,{recursive:true})
const tsc=spawnSync(process.platform==='win32'?'tsc.cmd':'tsc',[
  '--ignoreConfig','--target','ES2022','--module','esnext','--moduleResolution','bundler',
  '--strict','--skipLibCheck','--rewriteRelativeImportExtensions','--lib','ES2022,DOM',
  '--rootDir','lib/aureka','--outDir',out,'lib/aureka/quality-results.worker.ts'
],{cwd:root,stdio:'inherit',shell:process.platform==='win32'})
if(tsc.error||tsc.status!==0)throw tsc.error??Error('Quality worker TypeScript emit failed')
let wasm=false
const required=process.env.AUREKA_REQUIRE_WASM==='1'
const cargo=spawnSync('cargo',['--version'],{encoding:'utf8'})
const rustc=spawnSync('rustc',['--print','target-libdir','--target','wasm32-unknown-unknown'],{encoding:'utf8'})
if(!cargo.error&&cargo.status===0&&!rustc.error&&rustc.status===0&&existsSync(rustc.stdout.trim())){
  const target=join(root,'target')
  const build=spawnSync('cargo',['build','--locked','--offline','--release','--target','wasm32-unknown-unknown','--manifest-path','crates/aureka-engine/Cargo.toml','--target-dir',target],{cwd:root,stdio:'inherit'})
  if(build.error||build.status!==0)throw build.error??Error('Installed Rust Wasm toolchain failed to build')
  copyFileSync(join(target,'wasm32-unknown-unknown/release/aureka_engine.wasm'),join(out,'aureka_engine.wasm'))
  wasm=true
}else if(required)throw Error('Required Rust Wasm toolchain unavailable')
else console.log('Rust Wasm toolchain unavailable; using deterministic JavaScript worker.')
writeFileSync(join(out,'boot.js'),[
  "const queued=[];",
  "self.aurekaWasmAvailable="+JSON.stringify(wasm)+";",
  "self.onmessage=event=>queued.push(event);",
  "import('./quality-results.worker.js').then(()=>{const handler=self.onmessage;for(const event of queued.splice(0))handler(event)}).catch(()=>self.postMessage({kind:'unavailable'}));"
].join('\n'))
console.log('Quality worker built ('+(wasm?'Wasm + JS fallback':'JS fallback')+').')
