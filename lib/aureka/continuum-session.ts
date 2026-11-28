import { resolveContinuumPin, WORKSPACE_PIN_LIMIT, type ContinuumWorkspace } from './continuum-workspace.ts'
import { readWorkspaceHash } from './workspace-route.ts'
export const CONTINUUM_SESSION_KEY='aureka:continuum:session:v1'
type CanOpen=(destination:ContinuumWorkspace)=>boolean
export async function continuumScopeDigest(scope:string):Promise<string|null>{
  try{
    const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope))
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
  }catch{return null}
}
const validDigest=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
export function allowedContinuumPins(input:unknown,canOpen:CanOpen):string[]{
  if(!Array.isArray(input))return []
  const result:string[]=[]
  for(const id of input.slice(0,WORKSPACE_PIN_LIMIT*2)){
    if(typeof id!=='string'||result.includes(id))continue
    const destination=resolveContinuumPin(id)
    if(destination&&canOpen(destination))result.push(id)
    if(result.length>=WORKSPACE_PIN_LIMIT)break
  }
  return result
}
export function encodeContinuumSession(scope:string,pins:readonly string[],canOpen:CanOpen):string|null{
  if(!validDigest(scope))return null
  return JSON.stringify({version:1,scope,pins:allowedContinuumPins(pins,canOpen)})
}
export function decodeContinuumSession(raw:string|null,scope:string,canOpen:CanOpen):string[]|null{
  if(!raw||raw.length>1024||!validDigest(scope))return null
  try{
    const value=JSON.parse(raw)
    if(!value||typeof value!=='object'||Object.keys(value).some(k=>!['version','scope','pins'].includes(k))||
      value.version!==1||value.scope!==scope||!Array.isArray(value.pins))return null
    return allowedContinuumPins(value.pins,canOpen)
  }catch{return null}
}
export function clearContinuumSession(){
  try{window.sessionStorage.removeItem(CONTINUUM_SESSION_KEY)}catch{}
}
export function moveContinuumPin(pins:readonly string[],id:string,offset:-1|1):string[]{
  const next=allowedContinuumPins(pins,()=>true)
  const index=next.indexOf(id),target=index+offset
  if(index<0||target<0||target>=next.length)return next
  ;[next[index],next[target]]=[next[target],next[index]]
  return next
}

// S110: reversible presentation preferences only. Never replay a clinical action.
export type PinHistory={past:string[][];present:string[];future:string[][]}
const PIN_HISTORY_LIMIT=12
const samePins=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((id,i)=>id===b[i])
export function createPinHistory(pins:unknown,canOpen:CanOpen):PinHistory{
  return {past:[],present:allowedContinuumPins(pins,canOpen),future:[]}
}
export function stepPinHistory(history:PinHistory,action:'undo'|'redo'|readonly string[],canOpen:CanOpen):PinHistory{
  const present=allowedContinuumPins(history.present,canOpen)
  // A changed authorization scope invalidates all snapshots, even when
  // the caller has not yet remounted its scope-keyed navigation.
  if(!samePins(present,history.present)||[...history.past,...history.future].some(p=>!samePins(p,allowedContinuumPins(p,canOpen))))return createPinHistory(present,canOpen)
  if(action==='undo'){
    if(!history.past.length)return history
    return {past:history.past.slice(0,-1),present:history.past.at(-1)!.slice(),future:[present,...history.future].slice(0,PIN_HISTORY_LIMIT)}
  }
  if(action==='redo'){
    if(!history.future.length)return history
    return {past:[...history.past,present].slice(-PIN_HISTORY_LIMIT),present:history.future[0].slice(),future:history.future.slice(1)}
  }
  const next=allowedContinuumPins(action,canOpen)
  return samePins(present,next)?history:{past:[...history.past,present].slice(-PIN_HISTORY_LIMIT),present:next,future:[]}
}
// Fixed navigation paths only; never copy the current browser hash, search,
// patient/object identifiers, scope, recovery tokens or arbitrary text.
const SHARE_PATHS:Readonly<Record<string,string>>=Object.freeze({
  'home:':'beranda','nara:':'nara-ai',
  'patients:overview':'pasien','patients:directory':'pasien/direktori-pasien','patients:patterns':'pasien/pola-perawatan',
  'patients:icd':'pasien/pola-perawatan/icd','patients:los':'pasien/pola-perawatan/los','patients:readmisi':'pasien/pola-perawatan/readmisi','patients:visite':'pasien/pola-perawatan/visite','patients:pemulangan':'pasien/pola-perawatan/pemulangan',
  'clinical:realcost':'peningkatan-kinerja-klinis/realcost','clinical:audit-pathway':'peningkatan-kinerja-klinis/clinical-pathway','clinical:pathway-manual':'peningkatan-kinerja-klinis/clinical-pathway/manual','clinical:pathway-analysis':'peningkatan-kinerja-klinis/clinical-pathway/hasil-capaian','clinical:audit-clinical':'peningkatan-kinerja-klinis/audit-klinis','clinical:audit-death':'peningkatan-kinerja-klinis/audit-kematian','clinical:result-clinical-death':'peningkatan-kinerja-klinis/audit-klinis-dan-kematian/hasil-capaian',
  'quality:quality-overview':'indikator-mutu','quality:audit-indicators':'indikator-mutu/form-logbook','quality:profile-indicators':'indikator-mutu/profil-indikator','quality:result-unit':'indikator-mutu/hasil-capaian/unit-keseluruhan','quality:result-category':'indikator-mutu/hasil-capaian/kategori-indikator','quality:quality-reporting':'indikator-mutu/monitoring','quality:pic-performance':'indikator-mutu/monitoring/kinerja-pic','quality:quality-reconciliation':'indikator-mutu/rekonsiliasi','quality:spm':'indikator-mutu/spm','quality:sop':'indikator-mutu/spo',
  'secretariat:register':'sekretariat/register','secretariat:invitations':'sekretariat/undangan',
  'safety:overview':'keselamatan-pasien','safety:incidents':'keselamatan-pasien/incidents','safety:investigation':'keselamatan-pasien/investigation','safety:fmea-reactive':'keselamatan-pasien/fmea-reactive','safety:survey':'keselamatan-pasien/survey','safety:responses':'keselamatan-pasien/responses',
  'risk:overview':'manajemen-risiko','risk:register':'manajemen-risiko/register','risk:mitigation':'manajemen-risiko/mitigation','risk:connections':'manajemen-risiko/connections','risk:fmea':'manajemen-risiko/fmea','risk:fmea-overview':'manajemen-risiko/fmea-overview','risk:profile':'manajemen-risiko/profile','risk:evaluation':'manajemen-risiko/evaluation',
  'analytics:programs':'sekretariat/program-kerja','analytics:priorities':'sekretariat/program-kerja/area-prioritas','analytics:proposals':'sekretariat/program-kerja/usulan-indikator','analytics:timeline':'sekretariat/program-kerja/timeline','analytics:recommendations':'program/recommendations',
  'staff:directory':'sumber-daya-manusia/directory','staff:team':'sumber-daya-manusia/team','staff:oppe-fppe':'sumber-daya-manusia/oppe-fppe','staff:fppe':'sumber-daya-manusia/fppe','staff:training':'sumber-daya-manusia/in-house-training','staff:student-orientation':'sumber-daya-manusia/orientasi-mahasiswa',
  'settings:profile':'pengaturan/profile','settings:security':'pengaturan/security','settings:users':'pengaturan/users','settings:units':'pengaturan/units','settings:appearance':'pengaturan/appearance','settings:system':'pengaturan/system','settings:permissions':'pengaturan/permissions','settings:mydata':'pengaturan/mydata','settings:audit':'pengaturan/audit-log','settings:legal':'pengaturan/legal'
})
export function shareContinuumHash(id:string,canOpen:CanOpen):string|null{
  const dest=resolveContinuumPin(id)
  const path=Object.hasOwn(SHARE_PATHS,id)?SHARE_PATHS[id]:null
  if(!dest||!path||!canOpen(dest))return null
  const parsed=readWorkspaceHash('#'+path)
  return parsed.module===dest.module&&parsed.section===dest.section?'#'+path:null
}
