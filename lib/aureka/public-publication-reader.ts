import type { SupabaseClient } from '@supabase/supabase-js'
import { readAurekaPortfolioSummary } from './metric-contracts.ts'
import { safePublicPartition } from './public-publication-engine.ts'
export async function loadPublicInmFrom(client:SupabaseClient,year:number,month:number,signal:AbortSignal) {
  if(signal.aborted)throw new Error('Permintaan dibatalkan.')
  const period=String(year)+'-'+String(month).padStart(2,'0')
  const {data,error}=await client.functions.invoke('aureka-inm-calculate',{body:{year,month}})
  if(signal.aborted)throw new Error('Permintaan dibatalkan.')
  if(error)throw new Error('Kalkulasi INM server belum tersedia, akses tidak memadai, atau belum ada hasil tervalidasi. Muat ulang atau periksa sumber.')
  if(data?.period!==period||data?.engine!=='shared_quality_results_v1'||!Array.isArray(data?.payload?.indicators)||!data.payload.indicators.length||data.payload.indicators.length>13)throw new Error('Kontrak kalkulasi INM server tidak lengkap.')
  return data.payload as Record<string,unknown>
}
export async function loadPublicAggregateFrom(client:SupabaseClient,domain:'safety'|'risk',year:number,signal?:AbortSignal) {
  const result=await readAurekaPortfolioSummary(client,year,null,signal)
  const summary=result.data
  if(result.status!=='complete'||!summary||summary.year!==year||summary.room_id!==null) throw new Error('Ringkasan rumah sakit lengkap belum tersedia.')
  const data:Record<string,unknown>={}
  const monthly=(rows:{month:number;total:number}[])=>safePublicPartition(rows.filter(r=>Number.isInteger(r.month)&&r.month>=1&&r.month<=12).map(r=>({label:String(year)+'-'+String(r.month).padStart(2,'0'),count:r.total})))
  if(domain==='safety'){
    const trend=monthly(summary.incidents.monthly)
    const actions=safePublicPartition([{label:'Terbuka',count:summary.incidents.open},{label:'Ditutup',count:summary.incidents.closed}])
    if(trend.length)data.monthly=trend
    if(actions.length&&summary.incidents.open+summary.incidents.closed===summary.incidents.total)data.actions=actions
  }else{
    const trend=monthly(summary.risk.monthly)
    const levels=safePublicPartition(summary.risk.levels.map(r=>({label:r.label,count:r.count})).filter(r=>/^(very high|high|moderate|medium|low|very low|sangat tinggi|tinggi|sedang|rendah|sangat rendah)$/i.test(r.label)))
    if(trend.length)data.monthly=trend
    if(levels.length&&levels.reduce((n,r)=>n+r.count,0)===summary.risk.total)data.levels=levels
  }
  if(!Object.keys(data).length)throw new Error('Belum ada agregat yang memenuhi batas privasi dan kelengkapan publikasi.')
  return data
}
