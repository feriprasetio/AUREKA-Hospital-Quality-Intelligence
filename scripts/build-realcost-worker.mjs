import { existsSync, mkdirSync, copyFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const out = join(root, 'public/realcost-worker')
const entry = 'lib/aureka/realcost-import.worker.ts'
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
// Use the locked TypeScript compiler, without changing the app bundler.
// Native ES modules are emitted with .js relative import specifiers.
const tsc = spawnSync(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', [
  '--ignoreConfig', '--target', 'ES2022', '--module', 'esnext', '--moduleResolution', 'bundler',
  '--strict', '--skipLibCheck', '--rewriteRelativeImportExtensions',
  '--lib', 'ES2022,DOM', '--rootDir', 'lib/aureka', '--outDir', out, entry,
], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
if (tsc.error || tsc.status !== 0) throw tsc.error ?? new Error('Realcost worker TypeScript emit failed')
const excelRoot = dirname(require.resolve('exceljs-hardened/package.json'))
const browserBundle = ['dist/exceljs.min.js', 'dist/exceljs.js'].map(name => join(excelRoot,name)).find(existsSync)
if (!browserBundle) throw new Error('Locked ExcelJS browser distribution not found')
copyFileSync(browserBundle, join(out,'exceljs.js'))
// Keep the default Edge/INM kernel unchanged; only this build enables Realcost.
let wasm=false
const required=process.env.AUREKA_REQUIRE_WASM==='1'
const cargo=spawnSync('cargo',['--version'],{encoding:'utf8'})
const rustc=spawnSync('rustc',['--print','target-libdir','--target','wasm32-unknown-unknown'],{encoding:'utf8'})
if(!cargo.error&&cargo.status===0&&!rustc.error&&rustc.status===0&&existsSync(rustc.stdout.trim())){
  const target=join(root,'target')
  const build=spawnSync('cargo',['build','--locked','--offline','--release','--features','browser-kernels','--target','wasm32-unknown-unknown','--manifest-path','crates/aureka-engine/Cargo.toml','--target-dir',target],{cwd:root,stdio:'inherit'})
  if(build.error||build.status!==0)throw build.error??Error('Installed Realcost Wasm toolchain failed to build')
  copyFileSync(join(target,'wasm32-unknown-unknown/release/aureka_engine.wasm'),join(out,'aureka_engine.wasm'))
  wasm=true
}else if(required)throw Error('Required Realcost Wasm toolchain unavailable')
else console.log('Realcost uses deterministic JavaScript (Rust Wasm toolchain unavailable).')
// The existing optimized JS path benchmarked faster in the earlier proposal.
// Build and verify the optional kernel; enable only for controlled measurements.
const enabled=wasm&&process.env.AUREKA_ENABLE_REALCOST_WASM==='1'
// A classic worker can use the UMD browser distribution (no Node APIs).
// Queue the first message while native module imports resolve.
writeFileSync(join(out,'boot.js'), [
  "self.aurekaRealcostWasmAvailable="+JSON.stringify(enabled)+";",
  "const queued = [];",
  "self.onmessage = event => queued.push(event);",
  "try {",
  "  importScripts('./exceljs.js');",
  "  import('./realcost-import.worker.js').then(() => {",
  "    const handler = self.onmessage;",
  "    for (const event of queued.splice(0)) handler(event);",
  "  }).catch(() => self.postMessage({kind:'error',message:'Pembaca Excel gagal dimuat.'}));",
  "} catch { self.postMessage({kind:'error',message:'Mesin Excel tidak dapat dimuat.'}); }",
].join('\n'))
if (!existsSync(join(out,'realcost-import.worker.js'))) throw new Error('Missing emitted Realcost worker')
console.log('Realcost worker built as local JavaScript assets.')
