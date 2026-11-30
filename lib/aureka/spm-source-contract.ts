import type {SpmSourceSummary} from './spm-engine.ts'
type Visit={month:number;numerator:number;denominator:number;validated_numerator:number;validated_denominator:number;ready_records:number;validated_records:number}
type Falls={month:number;denominator:number;validated_records:number}
export type SpmSharedSource=Omit<SpmSourceSummary,'visite'|'falls'>&{year:number;basis:'shared_quality_results_v1';source_statuses:['ready','validated'];record_count:number;profile_count:11;visite:Visit[];falls:Falls[]}
const obj=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0
const count=(v:unknown):v is number=>number(v)&&Number.isSafeInteger(v)
export function parseSpmSharedSource(v:unknown,year:number):SpmSharedSource{
 const fail=()=>new Error('Kontrak sumber SPM tidak konsisten.')
 if(!obj(v)||v.year!==year||v.basis!=='shared_quality_results_v1'||v.profile_count!==11||!count(v.record_count)||!Array.isArray(v.source_statuses)||v.source_statuses.join(',')!=='ready,validated'||!Array.isArray(v.visite)||v.visite.length!==12||!Array.isArray(v.falls)||v.falls.length!==12)throw fail()
 for(let i=0;i<12;i++){
  const m=v.visite[i],f=v.falls[i]
  if(!obj(m)||!obj(f)||m.month!==i+1||f.month!==i+1||!['numerator','denominator','validated_numerator','validated_denominator'].every(k=>number(m[k]))||!count(m.ready_records)||!count(m.validated_records)||!count(f.denominator)||!count(f.validated_records))throw fail()
  const n=m as Visit,fall=f as Falls
  if(n.numerator>n.denominator||n.validated_numerator>n.validated_denominator||n.validated_numerator>n.numerator||n.validated_denominator>n.denominator||fall.validated_records>fall.denominator)throw fail()
 }
 const d=v as SpmSharedSource
 if(d.falls.reduce((n,m)=>n+m.denominator,0)>d.record_count||d.visite.reduce((n,m)=>n+m.ready_records+m.validated_records,0)>d.record_count)throw fail()
 return d
}
