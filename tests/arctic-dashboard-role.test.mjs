import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('dashboard delegates access to the shared capability guard and does not mount administrative workspace',()=>{
 const home=read('components/HomeClient.tsx')
 const dash=read('components/workspace/ActionableDashboard.tsx')
 const route=home.slice(home.indexOf("active==='home'?<>"),home.indexOf("active==='insights'?<>"))
 assert.match(route,/<ActionableDashboard/)
 assert.match(route,/canOpen=\{canOpenContinuumWorkspace\}/)
 assert.match(route,/if\(canOpenContinuumWorkspace\(target\)&&navigateWorkspace/)
 assert.match(dash,/ready&&canOpen\(\{module,section\}\)/)
 assert.match(dash,/actionItems\.filter\(a=>allowed\(a\.target\.module,a\.target\.section\)/)
 assert.doesNotMatch(route,/DashboardTools|PmkpPersonalValidation|OperationsCenter|WorkspaceReminders/)
 assert.doesNotMatch(dash,/Workspace Administrator|settings:users/)
})
