import { calculateSpmMonthly, type SpmIndicator } from './spm-engine.ts'
import {reportingMonths,centralInpatient,reportingRoomApplicable} from './spm-schedule.ts'

export const SPM_INPATIENT_ROOMS = [22,23,24,25,26,27] as const
export type ReportingIndicator = SpmIndicator & { id:string; code:string; title:string; group_name:string; owner_room_id:number|null; profile_year:number }
export type ReportingRoom = {id:number;name:string;code:string}
export type ReportingMeasurement = {indicator_id:string;profile_year:number;period_month:number;room_id:number|null;status:string;input_json:Record<string,unknown>;updated_at:string}
export type ReportingStatus = 'missing'|'draft'|'submitted'|'validated'|'review'
export type ReportingItem = {indicator:ReportingIndicator;status:ReportingStatus;sent:boolean;targetMet:boolean|null;updatedAt:string|null}
export type ReportingUnit = {room:ReportingRoom;items:ReportingItem[];expected:number;missing:number;draft:number;submitted:number;validated:number;review:number;reported:number;notMet:number;met:number;lastUpdated:string|null;state:'none'|'partial'|'review'|'complete'|'not_due'}
export function reportingSnapshot(indicators:readonly ReportingIndicator[], measurements:readonly ReportingMeasurement[], rooms:readonly ReportingRoom[], year:number, month:number) {
  const current=indicators.filter(i=>Number(i.profile_year)===year)
  const roomMap=new Map(rooms.map(r=>[Number(r.id),r]))
  const expected=new Map<number,Map<string,{indicator:ReportingIndicator;roomScope:number|null}>>()
  const unmapped:ReportingIndicator[]=[]
  const shared:ReportingIndicator[]=[]
  const schedulePending:ReportingIndicator[]=[]
  const central:ReportingIndicator[]=[]
  for(const i of current){
    if(i.source_mode!=='standalone'){shared.push(i);continue}
    if(centralInpatient(i)){central.push(i);continue}
    const schedule=reportingMonths(i)
    if(schedule===null)schedulePending.push(i)
    const inpatient=i.group_name==='Instalasi Rawat Inap'
    const ids=inpatient?SPM_INPATIENT_ROOMS:i.owner_room_id==null?[]:[Number(i.owner_room_id)]
    if(!inpatient && i.owner_room_id==null)unmapped.push(i)
    else if(!inpatient && !roomMap.has(Number(i.owner_room_id))) { /* outside caller's authorized scope or inactive */ }
    for(const id of ids){
      if(!roomMap.has(id)||inpatient&&!reportingRoomApplicable(i,id))continue
      const map=expected.get(id)??new Map()
      expected.set(id,map)
      if(schedule?.includes(month))map.set(i.id,{indicator:i,roomScope:inpatient?id:null})
    }
  }
  const saved=new Map(measurements.filter(m=>Number(m.profile_year)===year&&Number(m.period_month)===month).map(m=>[m.indicator_id+':'+(m.room_id==null?'all':Number(m.room_id)),m]))
  const units:ReportingUnit[]=[]
  for(const [id,entries] of expected){
    const items:ReportingItem[]=Array.from(entries.values(),({indicator,roomScope})=>{
      const m=saved.get(indicator.id+':'+(roomScope??'all'))
      if(!m)return {indicator,status:'missing',sent:false,targetMet:null,updatedAt:null}
      if(m.status==='draft')return {indicator,status:'draft',sent:false,targetMet:null,updatedAt:m.updated_at}
      const result=calculateSpmMonthly(indicator,m.input_json,null,month)
      const sent=m.status==='submitted'||m.status==='validated'
      const valid=sent&&result.value!=null&&result.status!=='invalid'
      return {indicator,status:valid?(m.status==='validated'?'validated':'submitted'):'review',sent,targetMet:valid?result.target_met:null,updatedAt:m.updated_at}
    })
    const count=(status:ReportingStatus)=>items.filter(i=>i.status===status).length
    const missing=count('missing'),draft=count('draft'),submitted=count('submitted'),validated=count('validated'),review=count('review'),reported=items.filter(i=>i.sent).length
    const state:ReportingUnit['state']=items.length===0?'not_due':reported===0?'none':reported<items.length?'partial':review?'review':'complete'
    units.push({room:roomMap.get(id)!,items,expected:items.length,missing,draft,submitted,validated,review,reported,notMet:items.filter(i=>i.targetMet===false).length,met:items.filter(i=>i.targetMet===true).length,lastUpdated:items.map(i=>i.updatedAt).filter((v):v is string=>Boolean(v)).sort().at(-1)??null,state})
  }
  const priority={none:0,partial:1,review:2,complete:3,not_due:4}
  units.sort((a,b)=>priority[a.state]-priority[b.state]||(a.reported/Math.max(1,a.expected))-(b.reported/Math.max(1,b.expected))||a.room.name.localeCompare(b.room.name,'id'))
  const total=units.reduce((a,u)=>({expected:a.expected+u.expected,reported:a.reported+u.reported,validated:a.validated+u.validated,review:a.review+u.review,submitted:a.submitted+u.submitted,missing:a.missing+u.missing,draft:a.draft+u.draft,notMet:a.notMet+u.notMet,met:a.met+u.met}),{expected:0,reported:0,validated:0,review:0,submitted:0,missing:0,draft:0,notMet:0,met:0})
  return {units,total,unmapped,shared,schedulePending,central}
}
export function reportingPeriodState(year:number,month:number,now=new Date()){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric'}).formatToParts(now)
  const y=Number(parts.find(p=>p.type==='year')?.value),m=Number(parts.find(p=>p.type==='month')?.value)
  const selected=year*12+month,current=y*12+m
  return selected>current?'future':selected===current?'ongoing':'closed'
}
export function latestClosedReportingPeriod(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric'}).formatToParts(now)
  const y=Number(parts.find(p=>p.type==='year')?.value),m=Number(parts.find(p=>p.type==='month')?.value)
  return {year:m===1?y-1:y,month:m===1?12:m-1}
}
export function reportingCsvCell(value:unknown){
  let s=String(value??'')
  if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s
  return '"'+s.replace(/"/g,'""')+'"'
}
