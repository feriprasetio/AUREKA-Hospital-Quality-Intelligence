import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { readAllPages } from './pagination.ts'
import type { IndicatorProfileForResults, ResultRecord } from './quality-results-engine.ts'
import { isOutpatientWaitingIndicator } from './outpatient-logbook.ts'
type IndicatorResponseReview = { record_id: string; indicator_id: string; review_status: string | null; response_code?: number | null; response_label?: string | null; raw_value?: Record<string, any> | null }
export type ProjectedIndicatorRecord = ResultRecord & { id:string; created_at:string; review_rows:IndicatorResponseReview[] }
export type OperationalIndicatorRecords =
  | { rows:ProjectedIndicatorRecord[]; includesReviews:true }
  | { rows:ResultRecord[]; includesReviews:false }
export type PublicInmSourceRecord=ProjectedIndicatorRecord & {form_fields?:unknown;form_data?:unknown}
export type PublicInmSource={profiles:IndicatorProfileForResults[];rows:PublicInmSourceRecord[]}
export type IndicatorResultDataset={profiles:IndicatorProfileForResults[];rows:ResultRecord[]}
export const indicatorRecordSelect = 'id,room_id,profile_year,record_date,status,created_at,updated_at,measurement_grain,indicator_values:core_data->indicator_values,source_import:core_data->source_import,core_record_date:core_data->>record_date,admission_at:core_data->>admission_at,admit:core_data->>admit'

/** One read path for Hasil Capaian and public INM: same profile versions, record fields and review hydration. */
export async function readIndicatorResultDataset(client:SupabaseClient|null,year:number,selectedRoom:number|null,signal:AbortSignal,inmOnly=false,statusMode:'all'|'validated'|'ready-and-validated'='all',readOperational?:()=>Promise<OperationalIndicatorRecords>,readPublicInm?:()=>Promise<PublicInmSource>):Promise<IndicatorResultDataset>{
  const q=()=>{if(!client)throw new Error('Direct source client unavailable.');return client.schema('aureka_quality')}
        // Isi formulir (form_fields/form_data) bisa besar per catatan. Baca dulu kolom ringkas dan tanggal
        // layanan; isi formulir hanya diambil untuk catatan yang benar-benar membutuhkannya (tanpa tanggal
        // layanan yang terbaca, atau indikator waktu tunggu Rawat Jalan yang dihitung dari isian form).
        const formSourceSelect = 'id,form_fields:core_data->form_fields,form_data:core_data->form_data'
        const profileQuery = () => readAllPages<IndicatorProfileForResults>((from, to) => {
          let request = q().from('indicator_profiles')
            .select('id,room_id,code,title,indicator_type,category,unit_of_measure,target_text,target_operator,target_value,numerator_definition,denominator_definition,measurement_grain,schema_json,options_json,version,profile_year')
            .eq('profile_year', year).eq('status', 'published').eq('is_active', true)
            .order('room_id').order('code').order('id')
          if (selectedRoom != null) request = request.eq('room_id', selectedRoom)
          if (inmOnly) request = request.ilike('indicator_type', 'INM%')
          return request.range(from, to).abortSignal(signal)
        })
        const recordQuery = (roomIds?:number[]) => readAllPages<ResultRecord>((from, to) => {
          let request: any = q().from('quality_records')
            .select(indicatorRecordSelect)
            .eq('profile_year', year)
            .neq('status', 'archived').is('archived_at', null)
          if (selectedRoom != null) request = request.eq('room_id', selectedRoom)
          if (inmOnly) request = request.eq('status','validated').in('room_id', roomIds ?? [])
          else if (statusMode==='validated') request=request.eq('status','validated')
          else if (statusMode==='ready-and-validated') request=request.in('status',['ready','validated'])
          return request.order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)
        })
        if(readPublicInm&&!inmOnly)throw new Error('Public source is INM only.')
        const publicSource=readPublicInm?await readPublicInm():null
        const [activeProfiles, loadedRecords, projected] = publicSource ?
          [publicSource.profiles,publicSource.rows.map(({form_fields:_formFields,form_data:_formData,...row})=>row),publicSource.rows] as const : inmOnly ? await (async()=>{
          const profiles=await profileQuery()
          const roomIds=[...new Set(profiles.map(p=>Number(p.room_id)))].filter(n=>Number.isSafeInteger(n)&&n>0)
          if (!roomIds.length) throw new Error('Profil INM aktif belum tersedia.')
          return [profiles,await recordQuery(roomIds),null] as const
        })() : readOperational && statusMode==='all' ? await (async()=>{
          const [profiles,batch]=await Promise.all([profileQuery(),readOperational()])
          return [profiles,batch.rows,batch.includesReviews?batch.rows:null] as const
        })() : [...await Promise.all([profileQuery(),recordQuery()]),null] as const
        if (signal.aborted) throw new Error('Permintaan dibatalkan.')
        const formRooms = new Set(activeProfiles.filter(p => isOutpatientWaitingIndicator(p.room_id, p.code)).map(p => Number(p.room_id)))
        const readableDate = (value: unknown) => typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Date.parse(value.trim().slice(0, 10)))
        const formIds = (loadedRecords as any[]).filter(row => formRooms.has(Number(row.room_id)) ||
          !(readableDate(row.record_date) || readableDate(row.core_record_date) || readableDate(row.admission_at))).map(row => String(row.id))
        const formById = new Map<string, any>()
        if(publicSource){
          const needed=new Set(formIds)
          for(const row of publicSource.rows)if(needed.has(row.id))formById.set(row.id,{id:row.id,form_fields:row.form_fields,form_data:row.form_data})
        }else for (let from = 0; from < formIds.length; from += 320) {
          if (signal.aborted) throw new Error('Permintaan dibatalkan.')
          const slice = formIds.slice(from, from + 320)
          const parts = await Promise.all([0, 80, 160, 240].map(offset => slice.slice(offset, offset + 80)).filter(ids => ids.length).map(ids =>
            readAllPages<any>((start, end) => q().from('quality_records').select(formSourceSelect).in('id', ids).order('id').range(start, end).abortSignal(signal))))
          for (const rows of parts) for (const row of rows) formById.set(String(row.id), row)
        }
        const records = (loadedRecords as any[]).map(row => ({ ...row, ...(formById.get(String(row.id)) ?? {}) })).map(({ review_rows: _reviewRows, ...row }: any): ResultRecord => ({
            ...row,
            core_data: {
              indicator_values: row.indicator_values ?? {},
              ...(row.form_fields != null || row.form_data != null ? { form_fields: row.form_fields ?? row.form_data ?? {} } : {}),
              ...(row.form_data != null ? { form_data: row.form_data } : {}),
              ...(row.admission_at != null ? { admission_at: row.admission_at } : {}),
              ...(row.core_record_date != null ? { record_date: row.core_record_date } : {}),
              ...(row.admit != null ? { admit: row.admit } : {}),
              ...(row.source_import != null ? { source_import: row.source_import } : {}),
            },
          }))

        // Reconciliation decisions live in quality_record_responses, not inside
        // quality_records.core_data. Hydrate the per-indicator review status before
        // calculation so a ready logbook cannot bypass an outstanding mapping review.
        const profileById = new Map(activeProfiles.map(profile => [String(profile.id ?? ''), profile]))
        const reviewRows: IndicatorResponseReview[] = []
        if (projected) {
          for (const record of projected) for (const row of record.review_rows) {
            if (profileById.has(String(row.indicator_id))) reviewRows.push(row)
          }
        } else if (profileById.size) {
          const recordIds = records.map(row => String(row.id))
          const batches: string[][] = []
          // Bound UUID query length and retain the existing six-request concurrency ceiling.
          for (let from = 0; from < recordIds.length; from += 80) batches.push(recordIds.slice(from, from + 80))
          for (let from = 0; from < batches.length; from += 6) {
            if (signal.aborted) throw new Error('Permintaan dibatalkan.')
            const results = await Promise.all(batches.slice(from, from + 6).map(ids =>
              readAllPages<IndicatorResponseReview>((start, end) => q().from('quality_record_responses')
                .select('record_id,indicator_id,review_status,response_code,response_label,raw_value')
                .in('record_id', ids).order('record_id').order('indicator_id').order('id')
                .range(start, end).abortSignal(signal)),
            ))
            for (const rows of results) for (const row of rows) {
              if (profileById.has(String(row.indicator_id))) reviewRows.push(row)
            }
          }
        }
        const rowById = new Map<string, ResultRecord>()
        records.forEach((row) => rowById.set(String(row.id), row))
        const reviewByRecordProfile = new Map<string, string>()
        const normalizedResponseByKey = new Map<string, IndicatorResponseReview>()
        for (const item of reviewRows) {
          const key = String(item.record_id) + '|' + String(item.indicator_id)
          const status = String(item.review_status ?? 'pending').trim().toLowerCase() || 'pending'
          const existing = reviewByRecordProfile.get(key)
          const isApproved = (value: string) => value === 'classified' || value === 'not_required'
          if (!normalizedResponseByKey.has(key)) normalizedResponseByKey.set(key,item)
          // Any unknown/pending duplicate must never be downgraded by an approved row.
          if (!existing || (!isApproved(status) && isApproved(existing))) reviewByRecordProfile.set(key, status)
        }
        for (const [key, reviewStatus] of reviewByRecordProfile) {
          const separator = key.indexOf('|')
          const recordId = key.slice(0, separator)
          const indicatorId = key.slice(separator + 1)
          const row: any = rowById.get(recordId)
          const profile = profileById.get(indicatorId)
          if (!row || !profile) continue
          const values = { ...(row.core_data?.indicator_values ?? {}) }
          const codeKey = String(profile.code ?? '')
          const idKey = String(profile.id ?? '')
          const valueKey = Object.prototype.hasOwnProperty.call(values, codeKey) ? codeKey
            : Object.prototype.hasOwnProperty.call(values, idKey) ? idKey : ''
          if (!valueKey || !values[valueKey] || typeof values[valueKey] !== 'object') {
            const response=normalizedResponseByKey.get(key)
            if (!response) continue
            const raw=response.raw_value&&typeof response.raw_value==='object'?response.raw_value:{}
            if (!Object.keys(raw).length && response.response_label == null && response.response_code == null) continue
            values[codeKey]={...raw,answer:raw.answer??response.response_label??'',code:raw.code??response.response_code??null,review_status:reviewStatus}
          } else {
            values[valueKey] = { ...values[valueKey], review_status: reviewStatus }
          }
          row.core_data = { ...(row.core_data ?? {}), indicator_values: values }
        }
        if (signal.aborted) throw new Error('Permintaan dibatalkan.')

  return {profiles:activeProfiles,rows:records}
}
