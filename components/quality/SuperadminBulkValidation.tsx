'use client'
import {useEffect,useRef,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseBulkValidationPreview,parseBulkValidationBatch,type BulkValidationPreview} from '@/lib/aureka/bulk-validation'
const labels:Record<string,string>={validated:'Sudah tervalidasi',not_ready:'Belum siap / draft',record_review_required:'Record perlu review',missing_record_date:'Tanggal tidak tersedia',inactive_room:'Unit tidak aktif',response_pending:'Respons belum direkonsiliasi',profile_mismatch:'Profil tidak sesuai',source_warning:'Warning sumber',missing_response_evidence:'Bukti respons belum tersedia',eligible:'Layak diproses massal'}
const fmt=(n:number)=>n.toLocaleString('id-ID')
export default function SuperadminBulkValidation({year,roomId,disabled,onCompleted}:{year:number;roomId:number|null;disabled:boolean;onCompleted:()=>void}){
 const [preview,setPreview]=useState<BulkValidationPreview|null>(null)
 const [loading,setLoading]=useState(false)
 const [busy,setBusy]=useState(false)
 const [reason,setReason]=useState('')
 const [done,setDone]=useState(0)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const stop=useRef(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true}},[])
 async function load(){
  setLoading(true);setError('')
  try{
   const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_validation_preview',{p_year:year,p_room:roomId})
   if(error)throw error
   if(mounted.current)setPreview(parseBulkValidationPreview(data,year,roomId))
  }catch(e){if(mounted.current){setPreview(null);setError(toUserFacingError(e,{fallback:'Pratinjau validasi tidak tersedia.'}))}}
  finally{if(mounted.current)setLoading(false)}
 }
 async function run(){
  if(!preview||preview.eligible===0||busy||loading||disabled||reason.trim().length<10)return
  if(!(await aurekaConfirm('Validasi hingga '+fmt(preview.eligible)+' record yang memenuhi pemeriksaan teknis pada cakupan ini. Anda bertanggung jawab atas persetujuan sumber; record draft, pending dan profil konflik tidak akan diproses. Setiap record dicatat atas akun Superadmin yang sedang login.',{title:'Validasi massal record layak?',confirmLabel:'Validasi record layak',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setBusy(true);setDone(0);setError('');setMessage('')
  let n=0
  try{
   // Bound work to the preview count; newly arriving records require another preview.
   while(n<preview.eligible&&!stop.current&&mounted.current){
    const limit=Math.min(100,preview.eligible-n)
    const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_validate_ready_batch',{p_year:year,p_room:roomId,p_limit:limit,p_reason:reason.trim()})
    if(error)throw error
    const batch=parseBulkValidationBatch(data,year,roomId,limit)
    n+=batch.validatedNow
    if(mounted.current)setDone(n)
    if(!batch.validatedNow||!batch.remainingEligible)break
   }
   if(mounted.current)setMessage(fmt(n)+' record berhasil diproses. '+(stop.current?'Dihentikan setelah batch terakhir. ':'')+'Periksa hasil pratinjau terbaru.')
  }catch(e){if(mounted.current)setError(fmt(n)+' record telah dikonfirmasi sebelum gangguan. '+toUserFacingError(e,{fallback:'Batch terhenti; muat ulang pratinjau sebelum melanjutkan.'}))}
  finally{if(mounted.current){setBusy(false);await load();onCompleted()}}
 }
 return <section className="qrcPanel" style={{display:'grid',gap:12,padding:16,border:'1px solid var(--line,#d7e2ea)',borderRadius:12}}>
  <div><h3>Validasi massal Superadmin</h3><p>Validasi hanya record siap yang memiliki bukti respons atau bukti pengukuran terstruktur yang konsisten. Persetujuan teknis tidak menggantikan pemeriksaan klinis. Data asli dan jejak audit dipertahankan.</p></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="qrcBtn" disabled={busy||loading||disabled} onClick={()=>void load()}>{loading?'Memeriksa…':'Periksa kelayakan record'}</button>{busy&&<button type="button" className="qrcBtn" onClick={()=>{stop.current=true;setMessage('Menghentikan setelah batch aktif selesai.')}}>Hentikan setelah batch</button>}</div>
  {preview&&<><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>{[['Total',preview.total],['Layak',preview.eligible],['Sudah tervalidasi',preview.validated],['Belum layak',preview.total-preview.validated-preview.eligible]].map(([label,n])=><div key={String(label)} style={{border:'1px solid var(--line,#d7e2ea)',borderRadius:8,padding:12}}><small>{label}</small><strong style={{display:'block',fontSize:22}}>{fmt(Number(n))}</strong></div>)}</div>
   <div style={{display:'grid',gap:5}}>{preview.states.map(s=><div key={s.state} style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{labels[s.state]||s.state}</span><b>{fmt(s.count)}</b></div>)}</div>
   <label className="qrcField">Alasan persetujuan Superadmin (minimal 10 karakter)<textarea maxLength={500} rows={2} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Dasar persetujuan atas data sumber yang diperiksa"/></label>
   <button className="qrcBtn success" type="button" disabled={busy||loading||disabled||preview.eligible===0||reason.trim().length<10} onClick={()=>void run()}>{busy?'Memvalidasi '+fmt(done)+' record…':'Validasi '+fmt(preview.eligible)+' record layak'}</button>
   {busy&&<progress max={Math.max(preview.eligible,1)} value={done} aria-label="Progres validasi massal"/>}
  </>}
  {message&&<div className="qrcSuccess" role="status">{message}</div>}{error&&<div className="qrcError" role="alert">{error}</div>}
  <small>Batch maksimal 100; record yang telah disimpan tidak divalidasi ulang. Record konflik harus direkonsiliasi melalui alur yang tersedia. Jangan menutup halaman selama proses aktif.</small>
 </section>
}
