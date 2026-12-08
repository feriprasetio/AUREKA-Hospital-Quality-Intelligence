import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('direct KPI selection is instantaneous; swipe remains native and current follows geometry',()=>{
 const source=readFileSync(new URL('../components/workspace/MobileKpiCarousel.tsx',import.meta.url),'utf8')
 assert.match(source,/element\.scrollTo\(\{[^}]*behavior: 'instant'/)
 assert.match(source,/addEventListener\('scroll', measure, \{ passive: true \}\)/)
 assert.match(source,/child\.getBoundingClientRect\(\)\.left/)
 assert.match(source,/aria-current=\{active === index/)
 assert.doesNotMatch(source,/behavior:.*smooth/)
})
