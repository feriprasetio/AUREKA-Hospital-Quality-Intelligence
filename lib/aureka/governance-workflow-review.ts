/** Domain-specific read-only preflight; the existing RPC remains the authority on transitions. */
export type WorkflowAction={id:string;improvement_method:string;status:string;cycle_plan:string;cycle_do:string;cycle_study_check:string;cycle_act:string;due_date:string|null;expected_output:string;evidence_url:string|null;last_evaluation:{result:string;decision:string;evaluated_at:string}|null}
export const GOVERNANCE_WORKFLOW_VERSION=1
const present=(value:unknown)=>typeof value==='string'&&value.trim().length>0
export function governanceWorkflowReview(a:WorkflowAction){
 const method=['PDCA','PDSA'].includes(a.improvement_method)?a.improvement_method:null
 const validStatus=['terbuka','berjalan','selesai','terverifikasi','dibatalkan'].includes(a.status)
 const stages=[['plan','Plan',a.cycle_plan],['do','Do',a.cycle_do],['study-check',method==='PDCA'?'Check':'Study / Check',a.cycle_study_check],['act','Act',a.cycle_act]].map(([id,label,value])=>({id,label,documented:present(value)}))
 return {method,validStatus,stages,missing:stages.filter(s=>!s.documented).length,hasOutput:present(a.expected_output),hasEvidence:present(a.evidence_url),hasEvaluation:!!a.last_evaluation&&present(a.last_evaluation.result)&&present(a.last_evaluation.decision)&&present(a.last_evaluation.evaluated_at)}
}
export function workflowActionCandidates(a:WorkflowAction,capabilities:{manage:boolean;progress:boolean;evaluate:boolean}){
 const review=governanceWorkflowReview(a)
 if(!review.validStatus||!review.method||!present(a.id))return []
 const actions:Array<'edit'|'progress'|'evaluate'>=[]
 if(capabilities.manage)actions.push('edit')
 if(capabilities.progress&&!['terverifikasi','dibatalkan'].includes(a.status))actions.push('progress')
 if(capabilities.evaluate&&a.status==='selesai')actions.push('evaluate')
 return actions
}
