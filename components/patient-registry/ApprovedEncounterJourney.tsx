'use client'
import TransferReviewPanel from './TransferReviewPanel'
import ClinicalEventReviewPanel from './ClinicalEventReviewPanel'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {parseApprovedEncounterJourney,journeyLabels,type ApprovedEncounterJourney as Journey} from '@/lib/aureka/approved-encounter-journey'
export default function ApprovedEncounterJourney({recordId,encounterId,roomId}:{recordId:string;encounterId:string;roomId:number|null}){
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{data?:Journey;error?:string}|null>(null)
 useEffect(()=>{
  const c=new AbortController()
  setResult(null)
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.rpc('aureka_approved_encounter_journey',{p_record_id:recordId,p_room:roomId}).abortSignal(c.signal)
   if(error)throw error
   const parsed=parseApprovedEncounterJourney(data,recordId,encounterId,roomId)
   if(!c.signal.aborted)setResult({data:parsed})
  }catch{if(!c.signal.aborted)setResult({error:'Riwayat encounter tidak dapat diverifikasi. Muat ulang atau periksa akses dan status tautan.'})}})()
  return()=>c.abort()
 },[recordId,encounterId,roomId,revision])
 const data=result?.data
 return <section className="ptLinkedSection" aria-label="Riwayat encounter disetujui">
  <b>Riwayat encounter lintas modul</b>
  <p>Hanya tautan sumber yang disetujui dan masih valid pada unit dalam kewenangan Anda. Urutan tanggal sumber bukan urutan kejadian klinis yang lengkap.</p>
  {!result&&<p role="status">Memuat riwayat encounter…</p>}
  {result?.error&&<p role="alert">{result.error}</p>}
  {data&&<><div className="ptLinkedRow"><strong>{data.admission_day} – {data.discharge_day}</strong><small>{data.events.length} dari {data.total} catatan terkait dalam cakupan</small></div>
   {data.events.map(e=><div className="ptLinkedRow" key={e.kind+':'+e.id}><strong>{journeyLabels[e.kind]} · {e.unit||'Unit tidak tercatat'}</strong><span>{e.event_date||'Tanggal tidak tersedia'} · {e.date_basis}</span><em>{e.status||'Status tidak tersedia'}</em><small>Referensi logbook: {e.source_id.slice(0,8)}</small></div>)}
   {data.total>data.events.length&&<p>Riwayat dibatasi 200 catatan. Jumlah total tidak berarti seluruh catatan ditampilkan.</p>}
  </>}
  <button type="button" className="prButton" onClick={()=>{setResult(null);setRevision(n=>n+1)}}>Muat ulang riwayat</button>
  {data&&<ClinicalEventReviewPanel key={recordId+encounterId} recordId={recordId} encounterId={encounterId} roomId={roomId}/>}
  {data&&<TransferReviewPanel key={recordId+encounterId} recordId={recordId} encounterId={encounterId}/>}
 </section>
}
