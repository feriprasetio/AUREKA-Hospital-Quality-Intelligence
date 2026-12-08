import { buildPublicInm, safePublicPartition } from '../aureka-inm-calculate/public-publication-engine.ts'
import type { IndicatorResult } from '../aureka-inm-calculate/quality-results-engine.ts'

export const liveDomains=['inm','safety','risk'] as const
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const allowedLabels:Record<string,readonly string[]>={classifications:['KPC','KNC','KTC','KTD','Sentinel'],actions:['Terbuka','Ditutup'],levels:['Sangat Rendah','Rendah','Sedang','Tinggi','Sangat Tinggi'],controls:['Terkendali/diterima','Belum terkendali']}
export function publicAggregate(value:unknown,domain:'safety'|'risk'){
 if(!isObject(value)||typeof value.period!=='string'||!isObject(value.payload))return null
 if(domain==='safety'&&!/^20[0-9]{2}$/.test(value.period))return null
 if(domain==='risk'&&!/^Posisi 20[0-9]{2}-[0-9]{2}-[0-9]{2} \/ tren 20[0-9]{2}$/.test(value.period))return null
 const payload:Record<string,unknown>={}
 for(const key of domain==='safety'?['classifications','monthly','actions']:['levels','controls','monthly']){
  const rows=value.payload[key]
  if(!Array.isArray(rows)||rows.length>12)continue
  if(!rows.every(r=>isObject(r)&&typeof r.label==='string'&&typeof r.count==='number'&&(key==='monthly'?/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(r.label):allowedLabels[key]?.includes(r.label))))continue
  const safe=safePublicPartition(rows.map(r=>({label:r.label,count:r.count})))
  if(safe.length)payload[key]=safe
 }
 return Object.keys(payload).length?{period:value.period,payload}:null
}
export function publicInm(results:IndicatorResult[],year:number,month:number){
 const period=String(year)+'-'+String(month).padStart(2,'0')
 const payload=buildPublicInm(results,year,month)
 // Explicit projection; never return profile metadata, original record, or arbitrary source strings.
 const previous:ReturnType<typeof buildPublicInm>[]=[]
 for(let m=Math.max(1,month-5);m<=month;m++){try{previous.push(buildPublicInm(results,year,m))}catch{}}
 const indicators=payload.indicators.map(i=>({
  code:i.code,title:i.title,actual:i.actual,target:i.target,operator:i.operator,unit:i.unit,period:i.period,
  numerator:i.numerator,denominator:i.denominator,status:i.status,source:'Indikator Mutu tervalidasi · '+period,
  trend:previous.flatMap(p=>p.indicators.filter(x=>x.code===i.code&&x.unit===i.unit).map(x=>({period:x.period,actual:x.actual,target:x.target})))
 }))
 return {period,payload:{indicators}}
}

export function closedCandidatePeriods(value:unknown,now:Date):string[]{
 if(!Array.isArray(value)||value.length>3||!value.every(p=>typeof p==='string'&&/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(p)))throw Error('Invalid source periods')
 const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit'}).format(now)
 return [...new Set<string>(value)].filter(p=>p<current).sort().reverse()
}
