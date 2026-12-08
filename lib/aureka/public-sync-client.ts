import type {SupabaseClient} from '@supabase/supabase-js'
import {loadPublicInmFrom,loadPublicAggregateFrom} from './public-publication-reader.ts'
import {runPublicSync,type SyncResult} from './public-sync-orchestrator.ts'
export function syncPublicSources(client:SupabaseClient,signal:AbortSignal,onResult?:(result:SyncResult)=>void){
 return runPublicSync({
  async listPeriods(signal){
   const {data,error}=await client.rpc('aureka_public_sync_periods').abortSignal(signal)
   if(error)throw new Error('Periode sumber tidak tersedia.')
   return data
  },
  load:(domain,period,signal)=>domain==='inm'?loadPublicInmFrom(client,Number(period.slice(0,4)),Number(period.slice(5)),signal):loadPublicAggregateFrom(client,domain,Number(period),signal),
  async write(domain,period,payload,signal){
   const {data,error}=await client.rpc('aureka_auto_sync_public_snapshot',{p_domain:domain,p_period_label:period,p_payload:payload}).abortSignal(signal)
   if(error)throw new Error('Sinkronisasi belum dikonfirmasi.')
   return data
  },
 },signal,new Date(),onResult)
}
