export type WorkflowReviewAction={id:string;title:string;status:string;improvement_method:string;responsible_level:string;due_date:string|null;cycle_plan:string;cycle_do:string;cycle_study_check:string;cycle_act:string}
export function reviewWorkflowStages(action:WorkflowReviewAction){
 const fields=[['plan','Plan',action.cycle_plan],['do','Do',action.cycle_do],['study_check',action.improvement_method==='PDCA'?'Check':action.improvement_method==='PDSA'?'Study':'Study / Check',action.cycle_study_check],['act','Act',action.cycle_act]] as const
 return fields.map(([id,label,value])=>({id,label,text:typeof value==='string'?value.trim():'',recorded:typeof value==='string'&&value.trim().length>0}))
}

/** Only a unique currently scoped row may be reviewed. */
export function resolveWorkflowReviewAction<T extends WorkflowReviewAction>(actions:readonly T[],id:string):T|null {
 if(typeof id!=='string'||!id.trim())return null
 const matches=actions.filter(a=>a.id===id)
 return matches.length===1?matches[0]:null
}
export function workflowReviewFingerprint(action:WorkflowReviewAction,scope:string,snapshot:string):string|null {
 if(!['PDCA','PDSA'].includes(action.improvement_method)||!['terbuka','berjalan','selesai','terverifikasi','dibatalkan'].includes(action.status)||!action.id.trim())return null
 return JSON.stringify([scope,snapshot,action])
}
