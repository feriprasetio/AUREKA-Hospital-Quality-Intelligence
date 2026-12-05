export type TargetStatus='all'|'met'|'miss'|'unknown'
export type DashboardTarget={module:string;section:string;incidentId?:string;picFilter?:'all'|'reported'|'missing';qualityFocus?:{year:number;month?:number;status?:TargetStatus;preview?:boolean};fmeaYear?:number;incidentFilter?:{status:'draft';year:number}}
export type PicMonthRow={user_id:string;room_id:number;pic_name:string;room_name:string;records:number;first_input_at:string|null;last_input_at:string|null}
export type PicMonth={month:string;generated_at:string;scope_complete:boolean;rows:PicMonthRow[]}
export type SafetyLatest={id:string;incident_code:string;incident_type:string;unit_name:string;incident_date:string|null;status:string;reported_at:string|null;case_category:string|null}
export type SafetySnapshot={year:number;generated_at:string;latest:SafetyLatest|null;draft_count:number;submitted_count:number;fmea_candidates:number|null}
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const string=(v:unknown):v is string=>typeof v==='string'
const date=(v:unknown):v is string=>string(v)&&Number.isFinite(Date.parse(v))
const byTimestamp=(a:string,b:string)=>Date.parse(a)-Date.parse(b)
const localDayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit',day:'2-digit'})
export function localDay(value:Date|string=new Date()):string{
 const d=new Date(value);if(!Number.isFinite(d.getTime()))return ''
 const parts=localDayFormat.formatToParts(d)
 const part=(k:string)=>parts.find(p=>p.type===k)?.value||''
 return part('year')+'-'+part('month')+'-'+part('day')
}
export function parsePicMonth(value:unknown,month:string,room:number|null):PicMonth{
 if(!object(value)||value.month!==month||!date(value.generated_at)||typeof value.scope_complete!=='boolean'||!Array.isArray(value.rows))throw Error('Kontrak monitoring PIC tidak sesuai periode.')
 const keys=new Set<string>()
 for(const r of value.rows){
  if(!object(r)||!string(r.user_id)||!count(r.room_id)||(room!==null&&r.room_id!==room)||!string(r.pic_name)||!string(r.room_name)||!count(r.records))throw Error('Data PIC tidak valid.')
  const first=r.first_input_at,last=r.last_input_at
  if(r.records===0 ? first!==null||last!==null : !date(first)||!date(last)||byTimestamp(first,last)>0)throw Error('Waktu pelaporan PIC tidak valid.')
  const key=r.user_id+':'+r.room_id;if(keys.has(key))throw Error('Duplikasi penugasan PIC.');keys.add(key)
 }
 return value as PicMonth
}
export function parseSafetySnapshot(value:unknown,year:number):SafetySnapshot{
 if(!object(value)||value.year!==year||!date(value.generated_at)||!count(value.draft_count)||!count(value.submitted_count)||!(value.fmea_candidates===null||count(value.fmea_candidates))||(typeof value.fmea_candidates==='number'&&value.fmea_candidates>value.submitted_count))throw Error('Kontrak IKP tidak sesuai periode.')
 const x=value.latest
 if(x!==null&&(!object(x)||!string(x.id)||!string(x.incident_code)||!string(x.incident_type)||!string(x.unit_name)||!string(x.status)||!(x.incident_date===null||date(x.incident_date))||!(x.reported_at===null||date(x.reported_at))||!(x.case_category===null||string(x.case_category))))throw Error('Data IKP terbaru tidak valid.')
 return value as SafetySnapshot
}
export function summarizePic(rows:readonly PicMonthRow[]){
 const groups=new Map<string,PicMonthRow[]>()
 for(const row of rows){const g=groups.get(row.user_id)||[];g.push(row);groups.set(row.user_id,g)}
 const people=[...groups.values()].map(items=>{
  const reported=items.filter(x=>x.records>0)
  return {id:items[0].user_id,name:items[0].pic_name,rooms:items.map(x=>x.room_name).join(', '),records:items.reduce((n,x)=>n+x.records,0),reported:reported.length>0,complete:reported.length===items.length,first:reported.map(x=>x.first_input_at!).sort(byTimestamp)[0]||null,last:reported.map(x=>x.last_input_at!).sort(byTimestamp).at(-1)||null,assignments:items.length,reportedAssignments:reported.length}
 })
 return {people,total:people.length,reported:people.filter(p=>p.reported).length,missing:people.filter(p=>!p.reported).length,partial:people.filter(p=>p.reported&&!p.complete).length}
}
export function picProgress(rows:readonly PicMonthRow[],month:string,today:string){
 const start=month.slice(0,7)
 const days=new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7)),0)).getUTCDate()
 const firstDays=summarizePic(rows).people.flatMap(person=>person.first?[localDay(person.first)]:[]).sort()
 let reported=0
 return Array.from({length:days},(_,i)=>{
  const day=i+1,key=start+'-'+String(day).padStart(2,'0')
  if(key>today)return {label:String(day),value:null}
  while(reported<firstDays.length&&firstDays[reported]<=key)reported++
  return {label:String(day),value:reported}
 })
}
export function summarizeTargets(values:readonly (boolean|null)[]){
 const met=values.filter(v=>v===true).length,miss=values.filter(v=>v===false).length,total=values.length,unknown=total-met-miss
 return {total,met,miss,unknown,percentage:total&&met+miss?100*met/total:null}
}
export function matchesTarget(value:boolean|null,filter:TargetStatus){return filter==='all'||(filter==='met'&&value===true)||(filter==='miss'&&value===false)||(filter==='unknown'&&value===null)}

/** Zero assignments is not evidence that reporting obligations were fulfilled. */
export function missingPicAction(scopeComplete:boolean|undefined,people:{total:number;missing:number}|null):number|null{
 return scopeComplete&&people&&people.total>0?people.missing:null
}
export function readyActionCounts(ready:number|null|undefined,eligibility:{eligible:number;states:readonly {state:string;count:number}[]}|null){
 // Ready is a workflow state, not the outcome of technical validation.
 if(!eligibility)return {eligible:null,blocked:null}
 const eligible=eligibility.eligible
 const blocked=eligibility.states.filter(s=>!['eligible','validated','not_ready'].includes(s.state)).reduce((n,s)=>n+s.count,0)
 // Independent reads can be inconsistent during concurrent imports or validation.
 if(ready!=null&&eligible+blocked!==ready)return {eligible:null,blocked:null}
 return {eligible,blocked}
}

/** 2026 is the centrally managed PMKP transition year, not a PIC compliance period.
 * Activation is evaluated in the hospital timezone, not the browser's timezone.
 */
export const PIC_REPORTING_START_MONTH='2027-01'
export function picReportingActive(month:string):boolean{
 return /^\d{4}-(0[1-9]|1[0-2])(?:-01)?$/.test(month)&&month.slice(0,7)>=PIC_REPORTING_START_MONTH
}


/** Presentation only: do not sum unlike workflow units (records, people, incidents). */
export type DashboardActionFilter='all'|'attention'|'unknown'|'clear'
export function dashboardActionStatus(count:number|null|undefined):Exclude<DashboardActionFilter,'all'>{
 return count==null?'unknown':count>0?'attention':'clear'
}
export function dashboardActionView<T extends {count:number|null|undefined}>(items:readonly T[],filter:DashboardActionFilter='all'){
 const counts={all:items.length,attention:0,unknown:0,clear:0}
 const groups:{attention:T[];unknown:T[];clear:T[]}={attention:[],unknown:[],clear:[]}
 for(const item of items){const status=dashboardActionStatus(item.count);counts[status]++;groups[status].push(item)}
 return {counts,items:filter==='all'?[...groups.attention,...groups.unknown,...groups.clear]:groups[filter]}
}
