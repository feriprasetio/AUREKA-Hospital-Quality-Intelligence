'use client'
import {useEffect,useState} from 'react'
import ApprovedEncounterAnalytics from './ApprovedEncounterAnalytics'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseEncounterCoverage,type EncounterCoverage} from '@/lib/aureka/canonical-encounter'
const fmt=(n:number)=>n.toLocaleString('id-ID')
export default function CanonicalEncounterCoverage({year,roomId}:{year:number;roomId:number|null}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:EncounterCoverage;error?:string}|null>(null)
 const key=JSON.stringify([year,roomId,revision])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
 const {data,error}=await aurekaSupabase.rpc('aureka_canonical_encounter_coverage',{p_year:year,p_room:roomId}).abortSignal(c.signal)
 if(error)throw error
 if(!c.signal.aborted)setResult({key,data:parseEncounterCoverage(data,year,roomId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Cakupan encounter belum tersedia.'})})}})();return()=>c.abort()},[open,year,roomId,key])
 const d=current?.data
 return <section className="prPanel" style={{display:'grid',gap:8}}>
 <h4>Cakupan encounter dengan bukti SIMRS</h4>
 <p>Relasi ditelaah melalui Direktori Pasien. Statistik ini tidak mengubah hasil LOS atau readmisi historis.</p>
 <button type="button" className="prButton" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup cakupan':'Periksa cakupan encounter'}</button>
 {open&&<>{!current?<p role="status">Memeriksa cakupan…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <div className="pmaKpis pmaKpis3">{([['Record sumber',d.records],['Siap, memenuhi prasyarat teknis',d.ready_technical],['Tervalidasi, memenuhi prasyarat',d.validated_technical],['Menunggu review',d.pending_live],['Record tertaut disetujui',d.approved_records],['Encounter kanonik unik',d.canonical_encounters]] as [string,number][]).map(([label,n])=><article key={label}><span>{label}</span><strong>{fmt(n)}</strong></article>)}</div>
 <p>{fmt(d.stale_links)} link tidak lagi sesuai sumber dan dikecualikan. {fmt(d.approved_records)} record disetujui dari {fmt(d.records)} record pada cakupan ini.</p>
 <ApprovedEncounterAnalytics year={year} roomId={roomId} revision={revision}/>
 <h4>Referensi langsung ke record yang disetujui</h4>
 <p>Clinical Pathway {fmt(d.pathway_links)} · Telaah klinis {fmt(d.clinical_review_links)} · Konsultasi IGD {fmt(d.consultation_links)}. Jumlah ini adalah referensi sumber, bukan jumlah pasien unik atau bukti urutan layanan.</p>
 </>}
 <button type="button" className="prButton" disabled={!current} onClick={()=>setRevision(n=>n+1)}>Muat ulang</button></>}
 </section>
}
