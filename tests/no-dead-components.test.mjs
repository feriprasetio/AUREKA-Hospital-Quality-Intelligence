import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, dirname, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// Penjaga: komponen/lib yang tidak dipakai di mana pun membuat UI lama gampang "hidup lagi".
// Setiap file di components/ dan lib/ harus terjangkau dari app/layout.tsx atau app/page.tsx.
const root = normalize(join(dirname(fileURLToPath(import.meta.url)), '..'))
const ALLOWED_UNUSED = new Set(['lib/aureka/csv-export.ts', 'lib/aureka/navigation-search.ts'])
const exts = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx']

function walk(dir) {
  const out = []
  for (const name of readdirSync(join(root, dir))) {
    const rel = dir + '/' + name
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel))
    else if (/\.(tsx?|mjs|js)$/.test(name)) out.push(rel)
  }
  return out
}
function resolve(from, spec) {
  let base
  if (spec.startsWith('@/')) base = spec.slice(2)
  else if (spec.startsWith('.')) base = relative(root, join(root, dirname(from), spec))
  else return null
  for (const e of exts) if (existsSync(join(root, base + e)) && statSync(join(root, base + e)).isFile()) return (base + e).replace(/\\/g, '/')
  return null
}

test('tidak ada komponen atau modul lib yang mati (tidak diimpor dari aplikasi)', () => {
  const all = [...walk('app'), ...walk('components'), ...walk('lib')]
  // Titik masuk: layout + setiap halaman (app/**/page.tsx, mis. app/lapor/page.tsx).
  const used = new Set(['app/layout.tsx', ...all.filter((f) => /^app\/(.+\/)?page\.tsx$/.test(f))])
  // Generated static worker is an application entrypoint only when both the
  // worker creation and build hook point to the same deployed directory.
  const realcostUi = readFileSync(join(root, 'components/RealcostAuditWorkspace.tsx'), 'utf8')
  const builder = readFileSync(join(root, 'scripts/build-realcost-worker.mjs'), 'utf8')
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.match(realcostUi, /new Worker\([^\n]*\/realcost-worker\/boot\.js/)
  assert.equal(pkg.scripts.prebuild, 'node scripts/build-realcost-worker.mjs && node scripts/build-quality-worker.mjs')
  assert.match(builder, /lib\/aureka\/realcost-import\.worker\.ts/)
  assert.match(builder, /public\/realcost-worker/)
  used.add('lib/aureka/realcost-import.worker.ts')
  const qualityUi = readFileSync(join(root, 'lib/aureka/browser-quality-computation.ts'), 'utf8')
  const qualityBuilder = readFileSync(join(root, 'scripts/build-quality-worker.mjs'), 'utf8')
  assert.match(qualityUi, /new Worker\([^\n]*\/quality-worker\/boot\.js/)
  assert.match(qualityBuilder, /lib\/aureka\/quality-results\.worker\.ts/)
  assert.match(qualityBuilder, /public\/quality-worker/)
  used.add('lib/aureka/quality-results.worker.ts')
  const queue = [...used]
  const re = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g
  while (queue.length) {
    const f = queue.pop()
    const src = readFileSync(join(root, f), 'utf8')
    // Worker entrypoints are bundled dependencies, not ordinary ES imports.
    const worker = /new\s+Worker\s*\(\s*new\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g
    for (const m of [...src.matchAll(re), ...src.matchAll(worker)]) {
      const r = resolve(f, m[1])
      if (r && !used.has(r)) { used.add(r); queue.push(r) }
    }
  }
  const dead = all.filter((f) => (f.startsWith('components/') || f.startsWith('lib/')) && !used.has(f) && !ALLOWED_UNUSED.has(f))
  assert.deepEqual(dead, [], 'Hapus file yang tidak dipakai (atau impor bila memang dibutuhkan): ' + dead.join(', '))
})
