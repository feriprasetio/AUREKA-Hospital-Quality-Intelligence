import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('portaled editors preserve the shared focus stack and keyboard-aware viewport',()=>{
  const hook=read('components/layout/useAccessibleDialog.ts'),css=read('app/modal.css')
  assert.match(hook,/attachMobileEditor\(dialog\)/)
  assert.match(hook,/detachMobileEditor\?\.\(\)/)
  assert.match(hook,/Math\.abs\(viewport.scale - 1\)/)
  for(const cls of ['aqEditorBack','psModalBackdrop','rmModalBackdrop','oppeModalBackdrop','sdEditBackdrop','cpBuilderOverlay','spmOverlay','secModalBackdrop','acdDrawerBack'])assert.ok(hook.includes(cls))
  assert.match(css,/border-radius: 24px 24px 0 0 !important/)
  assert.match(css,/--material-visible-height, 100dvh/)
})
test('mobile read cards retain actionable headers and preserve editable/complex tables',()=>{
  const source=read('components/workspace/WorkspaceTableViewport.tsx'),css=read('app/aurora.css')
  assert.match(source,/heads.length < 2 \|\| editable \|\| complexRows/)
  assert.match(source,/headers.some\(cell => cell.querySelector\('button, input, select'\)\)/)
  assert.match(css,/data-ak-header-controls="true"/)
  assert.match(css,/data-ak-status/)
})
