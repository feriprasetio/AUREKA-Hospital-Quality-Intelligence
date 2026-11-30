import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('source-first RTL is reachable for the 13 supported source types',()=>{
 const paths=['components/RiskManagementWorkspace.tsx','components/PatientSafetyWorkspace.tsx','components/ClinicalPathwayWorkspace.tsx','components/ClinicalDeathAuditWorkspace.tsx','components/governance/SecretariatWorkspace.tsx','components/governance/AnnualProgramWorkspace.tsx','components/QualitySettings.tsx','components/StandardsProcedureWorkspace.tsx','components/InHouseTrainingWorkspace.tsx','components/ReactiveFmeaWorkspace.tsx']
 const sources=paths.map(read).join('\n')
 for(const kind of ['indicator','incident','investigation','risk','fmea','mitigation','pathway','clinical_audit','priority','annual_activity','meeting','education','sop'])assert.ok(sources.includes('sourceKind="'+kind+'"'),kind)
 const panel=read('components/governance/SourceLinkedActionsPanel.tsx')
 assert.match(panel,/aureka_create_source_action/)
 assert.match(panel,/p_request_id:request.current/)
 assert.doesNotMatch(panel,/aureka_gov_save_action|\.insert\(/)
})
