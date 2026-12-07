import { existsSync, mkdirSync, copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
// A classic worker can use the UMD browser distribution (no Node APIs).
// Queue the first message while native module imports resolve.
writeFileSync(join(out,'boot.js'), [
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
const crate = join(root, 'crates/aureka-engine')
const engine = join(out, 'aureka-engine')
const wasmTarget = 'wasm32-unknown-unknown'
const available = command => spawnSync(command, ['--version'], { stdio: 'ignore' }).status === 0
const run = (command, args) => spawnSync(command, args, { cwd: crate, stdio: 'inherit' }).status === 0
mkdirSync(engine, { recursive: true })
let wasm = false
if (available('wasm-pack')) {
  wasm = run('wasm-pack', [
    'build', '--target', 'web', '--release', '--no-opt', '--no-pack', '--no-typescript',
    '--no-gitignore', '--out-dir', engine, '--out-name', 'aureka_engine', '.', '--locked',
  ])
}
if (!wasm && available('cargo')) {
  const version = readFileSync(join(crate, 'Cargo.lock'), 'utf8').match(/name = "wasm-bindgen"\nversion = "([^"]+)"/)?.[1]
  const targetDir = join(crate, 'target')
  const toolDir = join(targetDir, 'wasm-bindgen-' + version)
  const localBindgen = join(toolDir, 'bin', process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen')
  const bindgenVersion = spawnSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).stdout?.trim()
  if (version && run('cargo', ['build', '--locked', '--release', '--target', wasmTarget, '--target-dir', targetDir])) {
    const bindgen = bindgenVersion === 'wasm-bindgen ' + version ? 'wasm-bindgen' : localBindgen
    const cliReady = available(bindgen) || run('cargo', ['install', '--locked', 'wasm-bindgen-cli', '--version', version, '--root', toolDir])
    wasm = cliReady && run(bindgen, [
      '--target', 'web', '--no-typescript', '--out-dir', engine, '--out-name', 'aureka_engine',
      join(targetDir, wasmTarget, 'release', 'aureka_engine.wasm'),
    ])
  }
}
wasm = wasm && existsSync(join(engine, 'aureka_engine.js')) && existsSync(join(engine, 'aureka_engine_bg.wasm'))
if (!wasm) {
  rmSync(engine, { recursive: true, force: true })
  mkdirSync(engine, { recursive: true })
}
writeFileSync(join(engine, 'loader.js'), wasm ? [
  "export async function load() {",
  "  const engine = await import('./aureka_engine.js');",
  "  await engine.default();",
  "  return engine;",
  "}",
].join('\n') : 'export async function load() { return undefined; }\n')
console.log('Realcost worker built as local JavaScript assets (' + (wasm ? 'WASM engine available' : 'JavaScript fallback') + ').')
