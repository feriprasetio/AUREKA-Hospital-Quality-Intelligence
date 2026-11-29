const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const str=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v
const kinds=['logbook','pathway','clinical_review','consultation'] as const
export type JourneyKind=typeof kinds[number]
export const journeyLabels:Record<JourneyKind,string>={logbook:'Logbook mutu',pathway:'Clinical Pathway',clinical_review:'Telaah klinis',consultation:'Konsultasi IGD'}
export type EncounterEvent={kind:JourneyKind;id:string;source_id:string;room_id:number;event_date:string|null;date_basis:string;status:string|null;unit:string|null}
export type ApprovedEncounterJourney={record_id:string;room_id:number|null;encounter_id:string;basis:'approved_exact_source_links_v1';admission_day:string;discharge_day:string;total:number;events:EncounterEvent[]}
const dateBasis:Record<JourneyKind,string>={logbook:'Tanggal record',pathway:'Tanggal masuk pada audit',clinical_review:'Tanggal pembuatan telaah',consultation:'Tanggal konsultasi tercatat'}
export function parseApprovedEncounterJourney(v:unknown,recordId:string,encounterId:string,roomId:number|null):ApprovedEncounterJourney{
 const fail=()=>{throw new Error('Kontrak riwayat encounter tidak sesuai cakupan.') }
 if(!obj(v)||v.record_id!==recordId||v.encounter_id!==encounterId||v.room_id!==roomId||v.basis!=='approved_exact_source_links_v1'||!day(v.admission_day)||!day(v.discharge_day)||v.admission_day>v.discharge_day||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<1||!Array.isArray(v.events)||v.events.length!==Math.min(v.total,200))throw new Error('Kontrak riwayat encounter tidak sesuai cakupan.')
 const keys=new Set<string>()
 for(const e of v.events){
  if(!obj(e)||!kinds.includes(e.kind as JourneyKind)||!str(e.id)||!str(e.source_id)||typeof e.room_id!=='number'||!Number.isSafeInteger(e.room_id)||e.room_id<=0||(roomId!==null&&e.room_id!==roomId)||!(e.event_date===null||day(e.event_date))||e.date_basis!==dateBasis[e.kind as JourneyKind]||!(e.status===null||str(e.status))||!(e.unit===null||str(e.unit))||(e.kind==='logbook'&&e.id!==e.source_id)||(e.kind==='consultation'&&e.room_id!==6))fail()
  const row=e as EncounterEvent
  const key=row.kind+':'+row.id
  if(keys.has(key))fail()
  keys.add(key)
 }
 if(v.total<=200){
  const rows=v.events as EncounterEvent[]
  const sources=new Set(rows.filter(e=>e.kind==='logbook').map(e=>e.id))
  if(!sources.has(recordId)||rows.some(e=>!sources.has(e.source_id)))fail()
 }
 return v as ApprovedEncounterJourney
}
