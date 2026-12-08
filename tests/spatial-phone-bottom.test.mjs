import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectiveSpatialPreferences } from '../lib/ui/spatial-navigation.ts'

test('HP: rel kiri/kanan tampil sebagai bilah bawah; preferensi tersimpan tidak diubah', () => {
  const left = { position: 'left', mode: 'expanded', dock: false }
  assert.deepEqual(effectiveSpatialPreferences(left, true), { position: 'bottom', mode: 'compact', dock: false })
  assert.equal(effectiveSpatialPreferences({ ...left, position: 'right', mode: 'hidden' }, true).mode, 'hidden')
  assert.deepEqual(effectiveSpatialPreferences(left, false), left, 'laptop/tablet tetap sesuai pilihan')
  assert.deepEqual(effectiveSpatialPreferences({ ...left, position: 'top' }, true), { ...left, position: 'top' })
  assert.deepEqual(left, { position: 'left', mode: 'expanded', dock: false }, 'objek asli tidak dimutasi')
  const home = readFileSync(new URL('../components/HomeClient.tsx', import.meta.url), 'utf8')
  assert.match(home, /phoneMedia=window\.matchMedia\('\(max-width:768px\)'\)/)
  assert.match(home, /const spatial=spatialPhone\?\{\.\.\.effectiveSpatialPreferences\(spatialSaved,true\),position:'bottom' as const,mode:'compact' as const\}:effectiveSpatialPreferences\(spatialSaved,false\)/)
  // Menyimpan dari HP tidak menimpa posisi laptop dengan posisi tampilan HP.
  assert.match(home, /next\.position===spatial\.position\?\{\.\.\.next,position:spatialSaved\.position\}:next/)
})
