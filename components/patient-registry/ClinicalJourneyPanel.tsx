'use client'
import TransferSummary from './TransferSummary'
import ClinicalEventSummary from './ClinicalEventSummary'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseClinicalJourney,type ClinicalJourney} from '@/lib/aureka/clinical-journey-control'
const fmt=(n:number)=>n.toLocaleString('id-ID')
export default function ClinicalJourneyPanel({year,roomId}:{year:number;roomId:number|null}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:ClinicalJourney;error?:string}|null>(null)
 const key=JSON.stringify([year,roomId,revision])
 const current=result?.key===key?result:undefined
 useEffect(()=>{
  if(!open)return
  const c=new AbortController()
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.rpc('aureka_clinical_journey_summary',{p_year:year,p_room:roomId}).abortSignal(c.signal)
   if(error)throw error
   const parsed=parseClinicalJourney(data,year,roomId)
   if(!c.signal.aborted)setResult({key,data:parsed})
  }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Cakupan perjalanan klinis belum dapat dibaca.'})})}})()
  return()=>c.abort()
 },[open,year,roomId,key])
 const d=current?.data
 return <section className="prPanel" style={{padding:14,display:'grid',gap:12,border:'1px solid var(--line,#dbe4ec)',borderRadius:12}}>
  <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h3>Alur pelayanan klinis</h3><p>Ringkasan ketersediaan data pelayanan untuk area prioritas, termasuk STEMI.</p></div><button type="button" className="rmButton" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup':'Lihat cakupan alur'}</button></div>
  <ClinicalEventSummary key={year+":"+roomId} year={year} roomId={roomId} mode="journey"/>
  <TransferSummary key={year+":"+roomId} year={year} roomId={roomId}/>
  {open&&<>{current?.error?<p role="alert">{current.error}</p>:!d?<p role="status">Memuat data pelayanan…</p>:<>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>
    {([['Catatan pelayanan',d.record_count],['Catatan dengan tanggal lengkap',d.local_closed_episodes],['Catatan kemungkinan STEMI',d.stemi_candidates.n],['Pemetaan STEMI tervalidasi',d.stemi_candidates.validated]] as [string,number][]).map(([label,n])=><div key={label} style={{padding:10,border:'1px solid var(--line,#dbe4ec)',borderRadius:8}}><small>{label}</small><strong style={{display:'block',fontSize:22}}>{fmt(n)}</strong></div>)}
   </div>
   <div style={{overflowX:'auto'}}><table className="prTable rmTable" style={{width:'100%'}}><thead><tr><th>Sumber / tahap</th><th>Profil</th><th>Observasi terisi</th><th>Record</th><th>Observasi siap hasil resmi*</th><th>Episode ID lokal</th><th>Observasi non-episode</th></tr></thead><tbody>{d.stages.map(s=><tr key={s.stage}><td>{s.label}</td><td>{fmt(s.profiles)}</td><td>{fmt(s.observations)}</td><td>{fmt(s.source_records)}</td><td>{fmt(s.approved_observations)}</td><td>{fmt(s.linked_local_episodes)}</td><td>{fmt(s.non_episode_observations)}</td></tr>)}</tbody></table></div>
   <details className="workspaceUserHelp"><summary>Cara menghitung cakupan</summary><p>Hanya catatan tervalidasi dengan respons yang sudah diklasifikasikan atau tidak memerlukan klasifikasi. Ini bukan capaian indikator. Data farmasi, laboratorium dan radiologi dapat berupa agregat atau kejadian terpisah, dan satu catatan dapat masuk beberapa tahap.</p></details>
   <h4>Rekonsiliasi lintas audit</h4>
   <div style={{overflowX:'auto'}}><table className="prTable rmTable" style={{width:'100%'}}><thead><tr><th>Domain</th><th>Catatan</th><th>Tervalidasi</th><th>Link record asli</th><th>Bukti tambahan</th></tr></thead><tbody>
    <tr><td>Konsultasi IGD</td><td>{d.consultation?fmt(d.consultation.n):'Tidak tersedia'}</td><td>—</td><td>{d.consultation?fmt(d.consultation.linked):'—'}</td><td>{d.consultation?fmt(d.consultation.timed)+' waktu terverifikasi sumber':'Tidak tersedia pada scope'}</td></tr>
    <tr><td>Clinical Pathway</td><td>{fmt(d.pathway.n)}</td><td>{fmt(d.pathway.validated)}</td><td>{fmt(d.pathway.source_linked)}</td><td>{fmt(d.pathway.episode_linked)} Episode ID lokal</td></tr>
    <tr><td>Audit klinis/kematian</td><td>{fmt(d.clinical_review.n)}</td><td>{fmt(d.clinical_review.validated)}</td><td>{fmt(d.clinical_review.source_linked)}</td><td>—</td></tr>
   </tbody></table></div>
   <p>STEMI dihitung dari kandidat ICD-10 I21.0–I21.3, bukan nyeri dada saja. Belum ada inferensi pasien yang menjalani seluruh tahap. Angka nol berarti tidak ditemukan record pada sumber dan scope, bukan bukti tidak ada kasus.</p>
  </>}
  <button type="button" className="rmButton" disabled={!current} onClick={()=>setRevision(x=>x+1)}>Muat ulang</button></>}
 </section>
}
