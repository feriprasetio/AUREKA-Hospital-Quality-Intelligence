import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('import icon follows its named grid slot at every spatial breakpoint',()=>{
 const css=read('app/aureka-global.css'),view=read('components/UnifiedImportCenter.tsx')
 assert.match(view,/workspaceHeaderIcon workspaceGlobalServiceButton workspaceImportButton/)
 assert.match(css,/grid-template-areas:"menu search import nara inbox bell display profile"/)
 assert.equal((css.match(/grid-template-areas:"menu import nara inbox bell display profile" "search search search search search search search"/g)||[]).length,2)
 assert.match(css,/grid-template-areas:"menu menu display profile" "import nara inbox bell" "search search search search"/)
 const rule=css.match(/workspaceImportButton\{([^}]+)\}/)?.[1]??''
 assert.match(rule,/grid-area:import!important/)
 assert.doesNotMatch(rule,/grid-row\s*:/,'named areas must control the import row at all breakpoints')
})
test('portal import center uses scoped cards and separate history view',()=>{
 const view=read('components/UnifiedImportCenter.tsx'),css=read('app/aureka-global.css')
 assert.match(view,/destinations\.filter\(canOpen\)/)
 assert.match(view,/className="aicDestination"/)
 assert.match(view,/aria-pressed=\{tab==='history'\}/)
 assert.match(view,/rpc\('unified_import_history'\)/)
 assert.match(css,/\.aic \.aicDestination\{display:grid/)
 assert.match(css,/\.aicGrid\{grid-template-columns:minmax\(0,1fr\)/)
})
