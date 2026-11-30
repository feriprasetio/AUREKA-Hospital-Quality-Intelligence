const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const str=(v:unknown):v is string=>typeof v==='string'
const date=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v))
const decisions=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>=1&&v.length<=50&&v.every(x=>str(x)&&x.trim().length>=5&&x.trim().length<=2000)
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0
export type Minutes={id:string;summary:string;decisions_json:string[];finalized_at:string|null;updated_at:string}
export type DecisionLink={decision_no:number;action_id:string|null;title:string|null;status:string|null;active:boolean}
export type MinutesRevision={id:string;revision_no:number;summary:string;decisions_json:string[];finalized_at:string;current_final:boolean;links:DecisionLink[]}
export type MinutesWorkspace={meeting_id:string;minutes:Minutes|null;revisions:MinutesRevision[];actions:{id:string;title:string;status:string}[]}
export function parseMinutesWorkspace(v:unknown,id:string):MinutesWorkspace{
 const fail=()=>new Error('Kontrak notulen tidak sesuai.')
 if(!obj(v)||v.meeting_id!==id||!Array.isArray(v.revisions)||v.revisions.length>30||!Array.isArray(v.actions)||v.actions.length>100)throw fail()
 if(v.minutes!==null&&(!obj(v.minutes)||!str(v.minutes.id)||!str(v.minutes.summary)||!decisions(v.minutes.decisions_json)||!date(v.minutes.updated_at)||!(v.minutes.finalized_at===null||date(v.minutes.finalized_at))))throw fail()
 const d=v as MinutesWorkspace
 const seen=new Set<number>();let current=0
 for(const r of d.revisions){if(!obj(r)||!str(r.id)||!positive(r.revision_no)||seen.has(r.revision_no)||!str(r.summary)||!decisions(r.decisions_json)||!date(r.finalized_at)||typeof r.current_final!=='boolean'||!Array.isArray(r.links))throw fail();seen.add(r.revision_no);if(r.current_final){current++;if(r.finalized_at!==d.minutes?.finalized_at)throw fail()}const links=new Set<number>();for(const l of r.links){if(!obj(l)||!positive(l.decision_no)||l.decision_no>r.decisions_json.length||links.has(l.decision_no)||!(l.action_id===null||str(l.action_id))||!(l.title===null||str(l.title))||!(l.status===null||str(l.status))||typeof l.active!=='boolean'||l.active&&l.action_id===null)throw fail();links.add(l.decision_no)}}
 if(current!==(d.minutes?.finalized_at?1:0)||!d.actions.every(a=>obj(a)&&str(a.id)&&str(a.title)&&str(a.status))||new Set(d.actions.map(a=>a.id)).size!==d.actions.length)throw fail()
 return d
}
