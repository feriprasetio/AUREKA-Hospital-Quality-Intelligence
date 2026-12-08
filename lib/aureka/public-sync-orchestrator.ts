export type SyncDomain='inm'|'safety'|'risk'
export const syncDomains=['inm','safety','risk'] as const
const serverStatuses=['unchanged','staged','published','older','withdrawn','review'] as const
export type SyncStatus=typeof serverStatuses[number]|'unavailable'|'error'
export type SyncResult={domain:SyncDomain;period:string|null;status:SyncStatus}
type Dependencies={
 listPeriods:(signal:AbortSignal)=>Promise<unknown>
 load:(domain:SyncDomain,period:string,signal:AbortSignal)=>Promise<Record<string,unknown>>
 write:(domain:SyncDomain,period:string,payload:Record<string,unknown>,signal:AbortSignal)=>Promise<unknown>
}
export function syncCandidatePeriods(value:unknown,now:Date):Record<SyncDomain,string[]>{
 if(!Array.isArray(value)||!value.every(p=>typeof p==='string'&&/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(p)))throw new Error('Periode sumber tidak tersedia.')
 const current=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Pontianak',year:'numeric',month:'2-digit'}).format(now)
 const year=Number(current.slice(0,4))
 return {inm:[...new Set<string>(value)].filter(p=>p<current).sort().reverse().slice(0,3),safety:[String(year),String(year-1)],risk:[String(year),String(year-1)]}
}
export async function runPublicSync(deps:Dependencies,signal:AbortSignal,now=new Date(),onResult?:(result:SyncResult)=>void):Promise<SyncResult[]>{
 const check=()=>{if(signal.aborted)throw new Error('Sinkronisasi dibatalkan.')}
 check()
 const periods=syncCandidatePeriods(await deps.listPeriods(signal),now)
 const results:SyncResult[]=[]
 for(const domain of syncDomains){
  check()
  let result:SyncResult={domain,period:null,status:'unavailable'}
  for(const period of periods[domain]){
   check()
   let payload:Record<string,unknown>
   try{payload=await deps.load(domain,period,signal)}catch{check();continue}
   check()
   try{
    const status=await deps.write(domain,period,payload,signal)
    check()
    result={domain,period,status:serverStatuses.includes(status as typeof serverStatuses[number])?status as typeof serverStatuses[number]:'error'}
   }catch{check();result={domain,period,status:'error'}}
   // Never fall back to older data after a failed or rejected write.
   break
  }
  results.push(result);onResult?.(result)
 }
 return results
}
