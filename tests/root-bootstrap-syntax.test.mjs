import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script,runInNewContext} from 'node:vm'

test('root layout inline boot scripts parse as valid browser JavaScript',()=>{
  const source=readFileSync(new URL('../app/layout.tsx',import.meta.url),'utf8')
  const scripts=[...source.matchAll(/__html:\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g)]
  assert.equal(scripts.length,2,'expected both literal bootstrap scripts')
  for(const [,literal] of scripts) {
    const script=runInNewContext(literal)
    assert.doesNotThrow(()=>new Script(script))
  }
  const appearance=source.match(/const APPEARANCE_BOOTSTRAP = `([\s\S]*?)`/)
  assert.ok(appearance)
  assert.doesNotThrow(()=>new Script(appearance[1]))
})
