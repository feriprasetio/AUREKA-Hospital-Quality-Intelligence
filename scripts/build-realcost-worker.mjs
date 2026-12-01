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
console.log('Realcost worker built as local JavaScript assets.')
