import type { SupabaseClient } from '@supabase/supabase-js'
import { createdCursorFilter, readAllCreatedPages, type CreatedCursor } from './cursor-pagination.ts'
import { indicatorRecordSelect, type OperationalIndicatorRecords, type ProjectedIndicatorRecord } from './quality-result-dataset.ts'

/** Use the combined RPC where deployed; keep an indexed PostgREST path while rolling it out. */
export async function readOperationalIndicatorRecords(
  client: SupabaseClient, year: number, room: number|null, signal: AbortSignal,
): Promise<OperationalIndicatorRecords> {
  try {
    const rows=await readAllCreatedPages<ProjectedIndicatorRecord>(async (cursor,size)=>{
      const {data,error}=await client.rpc('aureka_indicator_result_read_page',{
        p_year:year,p_room:room,p_after_created_at:cursor?.created_at??null,
        p_after_id:cursor?.id??null,p_limit:size,
      }).abortSignal(signal)
      if(error) return {data:null,error}
      if(!Array.isArray(data)||data.some(row=>row==null||typeof row.id!=='string'||
        typeof row.created_at!=='string'||!Array.isArray(row.review_rows))){
        throw new Error('Halaman sumber capaian indikator tidak lengkap.')
      }
      return {data,error:null}
    },500,signal,(error,size)=>{
      const code=(error as {code?:string}|null)?.code
      // Retry the same cursor without skipping rows or resetting completed pages.
      return code==='57014'&&size>50?Math.max(50,Math.floor(size/2)):undefined
    })
    return {rows,includesReviews:true}
  } catch (error) {
    signal.throwIfAborted()
    const code=(error as {code?:string}|null)?.code
    // A missing endpoint is distinct from authorization, timeout, or malformed data.
    if(code!=='PGRST202'&&code!=='42883') throw error
  }
  const rows=await readAllCreatedPages<CreatedCursor>(async (cursor,size)=>{
    let query=client.schema('aureka_quality').from('quality_records').select(indicatorRecordSelect)
      .eq('profile_year',year).neq('status','archived').is('archived_at',null)
    if(room!=null) query=query.eq('room_id',room)
    if(cursor) query=query.or(createdCursorFilter(cursor))
    const {data,error}=await query.order('created_at',{ascending:false}).order('id').limit(size).abortSignal(signal)
    return {data:data as unknown as CreatedCursor[]|null,error}
  },500,signal)
  return {rows,includesReviews:false}
}
