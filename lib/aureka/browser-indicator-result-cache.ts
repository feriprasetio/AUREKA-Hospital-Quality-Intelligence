import type { SupabaseClient } from '@supabase/supabase-js'
import { readIndicatorResultDataset, type IndicatorResultDataset } from './quality-result-dataset'
import { readOperationalIndicatorRecords } from './browser-indicator-result-pages'
import { SessionDatasetCache } from './session-dataset-cache'

type Snapshot=IndicatorResultDataset & {loadedAt:string}
const cache=new SessionDatasetCache<Snapshot>()
export function invalidateIndicatorResultDatasetCache(){cache.clear()}

/** Browser-only operational reuse. Public Edge INM continues reading fresh data. */
export async function readCachedIndicatorResultDataset(client:SupabaseClient,year:number,room:number|null,signal:AbortSignal):Promise<Snapshot>{
  const session=async()=>{
    const {data,error}=await client.auth.getSession()
    return error?null:data.session?.access_token??null
  }
  return cache.read(client,session,JSON.stringify([year,room,'all']),signal,async sharedSignal=>{
    const dataset=await readIndicatorResultDataset(client,year,room,sharedSignal,false,'all',()=>readOperationalIndicatorRecords(client,year,room,sharedSignal))
    return {...dataset,loadedAt:new Date().toISOString()}
  })
}
