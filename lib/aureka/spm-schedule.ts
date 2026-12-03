// Reporting schedule from 2026 workbook Logbook (not from presence of values).
// Grey merged blocks denote off-schedule cells. Explicit overrides are profile-year specific.
export const SPM_REPORTING_PRESETS = [
  {label:'Bulanan',months:[1,2,3,4,5,6,7,8,9,10,11,12]},
  {label:'Dua bulanan',months:[2,4,6,8,10,12]},
  {label:'Triwulan',months:[3,6,9,12]},
  {label:'Caturwulan',months:[4,8,12]},
  {label:'Semesteran',months:[6,12]},
  {label:'Tahunan',months:[12]},
] as const
type ScheduleIndicator={code:string;profile_year?:number;calculation_config?:object|null}
const quarterly=new Set(['SPM-006','SPM-014','SPM-025','SPM-045','SPM-052','SPM-056','SPM-059','SPM-063','SPM-076','SPM-080','SPM-082'])
const applicabilityPending=new Set(['SPM-011','SPM-027','SPM-028','SPM-029','SPM-030'])
export function reportingMonths(i:ScheduleIndicator):readonly number[]|null {
  const config=i.calculation_config as Record<string,unknown>|undefined
  const explicit=config?.reporting_months
  if(explicit===null)return null
  if(Array.isArray(explicit)&&explicit.every(m=>Number.isInteger(m)&&m>=1&&m<=12))return [...new Set(explicit as number[])].sort((a,b)=>a-b)
  // Other years are not independently verified; future profiles inherit the 2026 template.
  if(i.profile_year!=null&&i.profile_year<2026&&/^SPM-\d{3}$/.test(i.code))return null
  if(applicabilityPending.has(i.code))return null
  if(quarterly.has(i.code))return SPM_REPORTING_PRESETS[2].months
  if(i.code==='SPM-077')return SPM_REPORTING_PRESETS[1].months
  if(i.code==='SPM-078')return SPM_REPORTING_PRESETS[3].months
  if(i.code==='SPM-084')return SPM_REPORTING_PRESETS[4].months
  return SPM_REPORTING_PRESETS[0].months
}
export function reportingFrequency(i:ScheduleIndicator){
  const months=reportingMonths(i)
  if(months===null)return 'Perlu konfirmasi'
  if(!months.length)return 'Tidak wajib'
  return SPM_REPORTING_PRESETS.find(p=>p.months.join(',')===months.join(','))?.label??'Jadwal khusus'
}
export function centralInpatient(i:ScheduleIndicator){return i.code==='SPM-025'}
export function reportingRoomApplicable(i:ScheduleIndicator,roomId:number){
  if(centralInpatient(i))return false
  if(i.code==='SPM-020'&&[22,25,26].includes(roomId))return false
  if(i.code==='SPM-026'&&[23,25,26,27].includes(roomId))return false
  if(['SPM-027','SPM-028','SPM-029','SPM-030'].includes(i.code)&&[22,23,27].includes(roomId))return false
  return true
}
