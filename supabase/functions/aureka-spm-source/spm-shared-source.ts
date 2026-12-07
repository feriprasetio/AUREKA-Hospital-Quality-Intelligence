import {calculateIndicatorResultsForProfiles,indicatorProfileIssue,type IndicatorProfileForResults,type ResultRecord} from './quality-results-engine.ts'
type IndicatorResponseReview = { record_id: string; indicator_id: string; review_status: string | null; response_code?: number | null; response_label?: string | null; raw_value?: Record<string, any> | null }
const profileKeys=['id','room_id','code','title','indicator_type','unit_of_measure','target_text','target_operator','target_value','numerator_definition','denominator_definition','measurement_grain','schema_json','options_json','version','profile_year'] as const
export function projectSpmProfiles(profiles:IndicatorProfileForResults[]):IndicatorProfileForResults[]{
 return profiles.map(p=>Object.fromEntries(profileKeys.map(k=>[k,p[k]])))
}
export function hydrateSpmSource(profiles:IndicatorProfileForResults[],rows:ResultRecord[],reviewRows:IndicatorResponseReview[]):ResultRecord[]{
 const records=rows.map(row=>({...row,core_data:{...row.core_data,indicator_values:{...row.core_data?.indicator_values}}}))
 const profileById = new Map(profiles.map(profile => [String(profile.id ?? ''), profile]))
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

 return records
}
const expected=new Set(['14.4','18.4','19.8','20.8','22.7','23.5','24.8','25.12','26.7','27.9','37.6'])
type SpmRollup = (values: Float64Array) => Float64Array | null
export function buildSpmVisitSource(profiles:IndicatorProfileForResults[],rows:ResultRecord[],year:number,rollup?:SpmRollup){
 const ps=projectSpmProfiles(profiles)
 if(ps.length!==11||new Set(ps.map(p=>p.code)).size!==11||ps.some(p=>!expected.has(String(p.code))||p.profile_year!==year||Number(p.room_id)!==Number(String(p.code).split('.')[0])||indicatorProfileIssue(p)))throw new Error('Profil visite SPM belum lengkap atau konsisten.')
 const provisional=calculateIndicatorResultsForProfiles(ps,rows,year,true)
 const official=calculateIndicatorResultsForProfiles(ps,rows,year,false)
 if(provisional.some(r=>r.continuous)||official.some(r=>r.continuous))throw new Error('Jenis pengukuran visite tidak ekuivalen.')
 if(rollup){
  const values=new Float64Array(ps.length*72)
  for(let profile=0;profile<ps.length;profile++){
   for(let month=0;month<12;month++){
    const offset=profile*72+month*6
    const draft=provisional[profile].monthly[month],validated=official[profile].monthly[month]
    values.set([draft.numerator,draft.denominator,validated.numerator,validated.denominator,draft.readyRecords,draft.validatedRecords],offset)
   }
  }
  const totals=rollup(values)
  if(totals?.length===72)return Array.from({length:12},(_,i)=>{
   const [numerator,denominator,validated_numerator,validated_denominator,ready_records,validated_records]=totals.subarray(i*6,i*6+6)
   return {month:i+1,numerator,denominator,validated_numerator,validated_denominator,ready_records,validated_records}
  })
 }
 return Array.from({length:12},(_,i)=>({
 month:i+1,numerator:provisional.reduce((n,r)=>n+r.monthly[i].numerator,0),denominator:provisional.reduce((n,r)=>n+r.monthly[i].denominator,0),
 validated_numerator:official.reduce((n,r)=>n+r.monthly[i].numerator,0),validated_denominator:official.reduce((n,r)=>n+r.monthly[i].denominator,0),
 ready_records:provisional.reduce((n,r)=>n+r.monthly[i].readyRecords,0),validated_records:provisional.reduce((n,r)=>n+r.monthly[i].validatedRecords,0)
 }))
}
