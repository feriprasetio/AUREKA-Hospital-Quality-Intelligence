'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseApprovedEncounterAnalytics,type ApprovedEncounterAnalytics as Analytics} from '@/lib/aureka/approved-encounter-analytics'
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:2})
export default function ApprovedEncounterAnalytics({year,roomId,revision}:{year:number;roomId:number|null;revision:number}){
 const key=JSON.stringify([year,roomId,revision])
 const [result,setResult]=useState<{key:string;data?:Analytics;error?:string}|null>(null)
 const current=result?.key===key?result:undefined
 useEffect(()=>{const c=new AbortController();void(async()=>{try{
  const {data,error}=await aurekaSupabase.rpc('aureka_approved_encounter_analytics',{p_year:year,p_room:roomId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseApprovedEncounterAnalytics(data,year,roomId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Analitik encounter belum tersedia.'})})}})();return()=>c.abort()},[year,roomId,key])
 const d=current?.data
 return <div style={{display:'grid',gap:8}}>
 <h4>LOS dan kunjungan ulang · encounter disetujui</h4>
 <p>Kohort berdasarkan tahun tanggal pulang, bukan tahun profil. Satu encounter dihitung satu kali dalam cakupan unit berizin. Statistik lama tidak digantikan.</p>
 {!current?<p role="status">Memuat analitik encounter…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <small>Data sampai {d.as_of} · {fmt(d.source_records)} record sumber</small>
 {d.encounters===0?<p>Belum ada encounter kanonik disetujui dalam kohort ini. LOS dan kunjungan ulang belum dapat diukur.</p>:<>
 <div className="pmaKpis pmaKpis3">{([['Encounter unik',d.encounters],['Rerata LOS (hari kalender)',d.los_mean_days],['Median LOS (hari kalender)',d.los_median_days]] as [string,number|null][]).map(([label,n])=><article key={label}><span>{label}</span><strong>{fmt(n)}</strong></article>)}</div>
 <div className="pmaKpis pmaKpis3">{([['Pulang hari yang sama',d.same_day],['LOS 1–3 hari',d.one_to_three],['LOS 4–7 hari',d.four_to_seven],['LOS ≥8 hari',d.eight_plus]] as [string,number][]).map(([label,n])=><article key={label}><span>{label}</span><strong>{fmt(n)}</strong></article>)}</div>
 <h4>Kandidat kunjungan ulang 30 hari</h4>
 <p>{fmt(d.mature_30d)} encounter memiliki jendela kalender 30 hari; {fmt(d.overlap_or_same_day)} encounter bertumpang tindih atau berbatas hari yang sama.</p>
 {d.eligible_observed_30d===0?<p>Belum ada kohort yang memenuhi syarat pengamatan.</p>:<p><strong>{fmt(d.repeat_observed_30d)}</strong> dari {fmt(d.eligible_observed_30d)} encounter memenuhi pola kunjungan ulang tercatat setelah tanggal pulang hingga 30 hari.</p>}
 <small>Bukan angka readmisi klinis: kunjungan terencana, transfer, perawatan masih berlangsung, jenis layanan, dan cakupan SIMRS belum terkonfirmasi. Kunjungan ulang hanya dari encounter lain yang telah disetujui dan selesai pada cakupan berizin. Tidak terlihat bukan berarti tidak terjadi.</small>
 </>}
 </>}
 </div>
}
