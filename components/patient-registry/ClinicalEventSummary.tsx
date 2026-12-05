'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {eventLabels,parseClinicalEventSummary,type ClinicalEventSummary as Summary} from '@/lib/aureka/clinical-event-observations'
export default function ClinicalEventSummary({year,roomId,mode}:{year:number;roomId:number|null;mode:'visite'|'discharge'|'journey'}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0)
 const [result,setResult]=useState<{key:string;data?:Summary;error?:string}|null>(null)
 const key=JSON.stringify([year,roomId,rev])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await readWithDeadline(signal=>aurekaSupabase.rpc('aureka_clinical_event_summary',{p_year:year,p_room:roomId}).abortSignal(signal),c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseClinicalEventSummary(data,year,roomId)})}catch(e){if(!c.signal.aborted)setResult({key,error:e instanceof ReadDeadlineError?e.message:toUserFacingError(e,{fallback:'Agregat kejadian aktual belum dapat dibaca.'})})}})();return()=>c.abort()},[open,key,year,roomId])
 const d=current?.data
 const rows=d?.kinds.filter(x=>mode==='journey'?['laboratory','radiology','pharmacy'].includes(x.kind):x.kind===mode)??[]
 const fmt=(x:number|null)=>x===null?'—':x.toLocaleString('id-ID')
 return <section className="prPanel" style={{display:'grid',gap:10}}><h3>{mode==='visite'?'Jam visite aktual dokter':mode==='discharge'?'Durasi keputusan pulang hingga keluar':'Interval pelayanan berbasis waktu aktual'}</h3><p>Hanya kejadian pelayanan yang sudah disetujui.</p><details className="workspaceUserHelp"><summary>Sumber data</summary><p>Catatan harus terhubung dengan kunjungan yang masih memiliki tautan aktif. Tahun ditentukan dari waktu awal kejadian dalam WIB.</p></details>
 <button className="prButton" type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup analitik aktual':'Lihat analitik aktual'}</button>
 {open&&<>{current?.error?<p role="alert">{current.error}</p>:!d?<p role="status">Memuat observasi…</p>:<>
 {rows.length===0?<p>Belum ada observasi aktual yang disetujui pada cakupan ini.</p>:<WorkspaceTableViewport className="prTableWrap" label="Observasi pelayanan aktual"><table className="prTable"><thead><tr><th>Kejadian</th><th>Observasi</th>{mode!=='visite'&&<><th>Rerata (menit)</th><th>Median (menit)</th></>}</tr></thead><tbody>{rows.map(x=><tr key={x.kind}><td>{eventLabels[x.kind]}</td><td>{fmt(x.n)}</td>{mode!=='visite'&&<><td>{fmt(x.mean_minutes)}</td><td>{fmt(x.median_minutes)}</td></>}</tr>)}</tbody></table></WorkspaceTableViewport>}
 {mode==='visite'&&<>{!d.named_allowed?<p>Rincian dokter tidak tersedia sesuai kewenangan.</p>:d.doctors.length===0?<p>Belum ada dokter dengan minimal lima observasi.</p>:<WorkspaceTableViewport className="prTableWrap" label="Observasi pelayanan aktual"><table className="prTable"><thead><tr><th>Dokter pelaksana</th><th>Observasi</th><th>Sebelum 06.00</th><th>06.00–sebelum 14.00</th><th>Mulai 14.00</th></tr></thead><tbody>{d.doctors.map(x=><tr key={x.staff_id}><td>{x.name}</td><td>{x.n}</td><td>{x.before_06}</td><td>{x.morning}</td><td>{x.after_14}</td></tr>)}</tbody></table></WorkspaceTableViewport>}</>}
 <details className="workspaceUserHelp"><summary>Ketentuan statistik</summary><p>Rincian dokter dan statistik waktu memerlukan minimal lima kejadian. Angka dihitung per kejadian, bukan per pasien berbeda; tidak otomatis menjadi indikator resmi atau OPPE. Catatan ganda dengan identitas sumber berbeda masih memerlukan pemeriksaan.</p></details>
 </>}<button type="button" className="prButton" disabled={!current} onClick={()=>setRev(x=>x+1)}>Muat ulang</button></>}
 </section>
}
