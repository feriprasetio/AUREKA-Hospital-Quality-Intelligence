import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('animation layers load after visual theme and component styles', () => {
  const layout = read('app/aureka-global.css')
  const imports = [...layout.matchAll(/@import ['"]([^'"]+\.css)['"];?/g)].map((match) => match[1].replace('./', ''))
  assert.ok(!imports.includes('landing-motion.css'), 'retired animation sheet stays out of active cascade')
  assert.ok(imports.indexOf('account-password.css') > imports.indexOf('modal.css'))
  assert.ok(imports.indexOf('motion.css') < imports.indexOf('aureka-navigation-consolidated.css'), 'motion layer loads before final navigation overrides')
  assert.ok(imports.indexOf('aureka-navigation-consolidated.css') < imports.indexOf('aureka-global-navigation.css'), 'global navigation tokens supersede legacy navigation rules')
  assert.ok(imports.indexOf('aureka-global-navigation.css') < imports.indexOf('aureka-universal-tabs.css'), 'universal module tabs load after global navigation')
  assert.ok(imports.indexOf('aureka-universal-tabs.css') < imports.indexOf('aureka-navigation-repair.css'), 'navigation repair is the final scoped workspace cascade')
  assert.ok(imports.indexOf('aureka-navigation-repair.css') < imports.indexOf('aureka-acrylic-navigation-polish.css'), 'acrylic polish loads after the scoped navigation repair')
  assert.ok(imports.indexOf('aureka-acrylic-navigation-polish.css') < imports.indexOf('aureka-layout-integrity.css'), 'layout integrity is the final workspace cascade after acrylic polish')
})

test('risk-matrix animation selectors are valid and cover staggered rows', () => {
  const css = read('app/motion.css')
  assert.doesNotMatch(css, /:is\.[A-Za-z_-]/, 'invalid :is selector syntax must not regress')
  for (const row of ['2', '3', '4', 'n\\+5']) {
    assert.match(css, new RegExp('\\.rmMatrixRow:nth-child\\(' + row + '\\)'))
  }
  assert.match(css, /:is\(\.rmMatrixCell, \.ovCell\)/)
})

test('motion respects operating-system reduced-motion preference', () => {
  const css = read('app/motion.css')
  const landing = read('app/aureka-landing.css')
  const auth = read('app/public-landing-auth-redesign.css')
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/)
  assert.match(landing, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?animation:\s*none\s*!important/)
  assert.match(auth, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.authArctic \.authSpin\s*\{\s*animation:\s*none\s*!important/)
  assert.match(read('app/aureka-refined.css'), /@media \(prefers-reduced-motion: reduce\)/)
})
