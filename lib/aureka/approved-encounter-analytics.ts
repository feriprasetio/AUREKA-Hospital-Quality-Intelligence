const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const metric=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v
export type ApprovedEncounterAnalytics={
 year:number;room_id:number|null;as_of:string;basis:'approved_encounter_discharge_year_v1'
 encounters:number;source_records:number;los_mean_days:number|null;los_median_days:number|null
 same_day:number;one_to_three:number;four_to_seven:number;eight_plus:number
 mature_30d:number;overlap_or_same_day:number;eligible_observed_30d:number;repeat_observed_30d:number
}
export function parseApprovedEncounterAnalytics(v:unknown,year:number,roomId:number|null):ApprovedEncounterAnalytics{
 const fail=()=>new Error('Kontrak analitik encounter tidak sesuai cakupan atau jumlah sumber.')
 if(!v||typeof v!=='object'||Array.isArray(v))throw fail()
 const d=v as Record<string,unknown>
 if(d.year!==year||d.room_id!==roomId||d.basis!=='approved_encounter_discharge_year_v1'||!date(d.as_of)||!['encounters','source_records','same_day','one_to_three','four_to_seven','eight_plus','mature_30d','overlap_or_same_day','eligible_observed_30d','repeat_observed_30d'].every(k=>count(d[k])))throw fail()
 const a=v as ApprovedEncounterAnalytics
 if(a.encounters>a.source_records||a.same_day+a.one_to_three+a.four_to_seven+a.eight_plus!==a.encounters||a.mature_30d>a.encounters||a.overlap_or_same_day>a.encounters||a.eligible_observed_30d>a.mature_30d||a.eligible_observed_30d+a.overlap_or_same_day>a.encounters||a.eligible_observed_30d<Math.max(0,a.mature_30d-a.overlap_or_same_day)||a.repeat_observed_30d>a.eligible_observed_30d)throw fail()
 if(a.encounters===0?(a.los_mean_days!==null||a.los_median_days!==null||a.source_records!==0):(!metric(a.los_mean_days)||!metric(a.los_median_days)))throw fail()
 return a
}
