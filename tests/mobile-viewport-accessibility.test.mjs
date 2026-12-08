import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const layout = readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8')

test('mobile viewport preserves user zoom while retaining responsive sizing', () => {
  const viewport = layout.match(/export const viewport: Viewport = \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(viewport, /width: 'device-width'/)
  assert.match(viewport, /initialScale: 1/)
  assert.doesNotMatch(viewport, /maximumScale\s*:/, 'do not artificially cap pinch-to-zoom')
  assert.doesNotMatch(viewport, /userScalable\s*:\s*false/, 'never disable browser zoom')
})


test('narrow phone layout reserves full rows for brand and search', () => {
  const css=readFileSync(new URL('../app/aureka-global.css',import.meta.url),'utf8')
  assert.match(css,/@media\(max-width:420px\)[\s\S]*?grid-template-areas:"menu menu display profile" "import nara inbox bell" "search search search search"/)
  assert.match(css,/safe-area-inset-left/)
  assert.match(css,/\.arcticQuickResults button\{min-height:44px/)
})

test('shared modal follows the visible viewport without suppressing pinch zoom', () => {
  const source=readFileSync(new URL('../components/ui/AurekaModal.tsx',import.meta.url),'utf8')
  const css=readFileSync(new URL('../app/modal.css',import.meta.url),'utf8')
  assert.match(source,/window\.visualViewport/)
  assert.match(source,/Math\.abs\(viewport\.scale - 1\)/)
  assert.match(source,/viewport\.addEventListener\('resize', sync\)/)
  assert.match(source,/viewport\.removeEventListener\('resize', sync\)/)
  assert.match(source,/viewport\.removeEventListener\('scroll', sync\)/)
  assert.match(css,/height: var\(--ak-visible-height, 100dvh\)/)
  assert.match(css,/inset: var\(--ak-visible-top, 0px\) 0 auto/)
  assert.match(css,/\.akModalFoot button \{ min-height: 48px/)
})
