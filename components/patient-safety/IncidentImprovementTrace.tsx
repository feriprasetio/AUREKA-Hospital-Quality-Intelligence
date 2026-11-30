'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseIncidentImprovementTrace,type IncidentImprovementTrace as Trace} from '@/lib/aureka/incident-improvement-trace'
export default function IncidentImprovementTrace({incidentId}:{incidentId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:Trace;error?:string}|null>(null)
 const key=JSON.stringify([incidentId,revision])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{
  const {data,error}=await aurekaSupabase.rpc('aureka_incident_improvement_trace',{p_incident_id:incidentId}).abortSignal(c.signal)
  if(error)throw error
  if(!c.signal.aborted)setResult({key,data:parseIncidentImprovementTrace(data,incidentId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Jejak perbaikan belum dapat dibaca sesuai kewenangan.'})})}})();return()=>c.abort()},[incidentId,key,open])
 const d=current?.data
 return <section className="psFormSection" style={{display:'grid',gap:10}}>
 <h4>Jejak perbaikan lintas modul</h4>
 <p>Insiden → investigasi / FMEA reaktif → risiko dan RTP → evaluasi RTL. Hanya referensi eksplisit yang dihitung.</p>
 <button type="button" className="psBtn" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup jejak':'Lihat jejak perbaikan'}</button>
 {open&&<>{!current?<p role="status">Memeriksa relasi sumber…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>
 {([['Investigasi',d.investigations],['Investigasi ditutup',d.investigations_closed],['FMEA reaktif',d.reactive_fmea],['Risiko terkait',d.risks],['RTP terkait',d.mitigation_plans],['RTL unik',d.actions],['RTL dievaluasi',d.actions_evaluated],['RTL berstatus terverifikasi efektif',d.actions_verified_effective]] as [string,number][]).map(([label,n])=><div key={label} style={{border:'1px solid var(--line)',borderRadius:8,padding:10}}><small>{label}</small><div><strong>{n.toLocaleString('id-ID')}</strong></div></div>)}
 </div>
 <h4>Sinyal laporan serupa · 90 hari</h4>
 {d.similar_reports===null?<p>Belum dapat dinilai: laporan masih draft atau tanggal/unit/jenis insiden tidak memenuhi prasyarat.</p>:<p><strong>{d.similar_reports.similar_reports}</strong> laporan non-draft dengan unit dan jenis yang sama dalam {d.similar_reports.observed_days} dari 90 hari pengamatan ({d.similar_reports.window_complete?'jendela lengkap':'jendela belum lengkap'}).</p>}
 <small>Kesamaan unit dan jenis bukan bukti pengulangan penyebab klinis. Tanggal hari yang sama tidak dihitung; draft dikecualikan. Status efektif adalah keputusan evaluasi tercatat, bukan verifikasi independen isi bukti. Tidak ada status risiko atau insiden yang diubah otomatis.</small>
 </>}
 <button type="button" className="psBtn" disabled={!current} onClick={()=>setRevision(v=>v+1)}>Muat ulang</button></>}
 </section>
}
