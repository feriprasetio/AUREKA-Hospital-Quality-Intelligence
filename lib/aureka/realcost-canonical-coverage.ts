export const CANONICAL_COST_STATES=[
 ['identity_or_dates_missing','Identitas atau tanggal tidak lengkap'],
 ['ambiguous','Kunci impor, pasien atau encounter ambigu'],
 ['patient_not_indexed','Pasien belum terpetakan secara persis'],
 ['no_approved_encounter','Belum ada encounter disetujui yang cocok'],
 ['unique_approved_encounter_candidate','Kandidat tunggal encounter disetujui'],
] as const
type State=typeof CANONICAL_COST_STATES[number][0]
export type RealcostCanonicalCoverage={import_id:string;basis:'approved_encounter_exact_candidate_v1';episodes:number;states:{state:State;count:number}[]}
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const count=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0
export function parseRealcostCanonicalCoverage(x:unknown,importId:string):RealcostCanonicalCoverage{
 const fail=()=>new Error('Cakupan encounter dan biaya tidak sesuai kontrak sumber.')
 if(!obj(x)||x.import_id!==importId||x.basis!=='approved_encounter_exact_candidate_v1'||!count(x.episodes)||!Array.isArray(x.states)||!x.states.every(s=>obj(s)&&CANONICAL_COST_STATES.some(([k])=>k===s.state)&&count(s.count)))throw fail()
 const d=x as RealcostCanonicalCoverage
 if(new Set(d.states.map(s=>s.state)).size!==d.states.length||d.states.reduce((n,s)=>n+s.count,0)!==d.episodes)throw fail()
 return d
}
