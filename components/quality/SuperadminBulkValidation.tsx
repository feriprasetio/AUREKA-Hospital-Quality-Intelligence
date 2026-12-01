'use client'
import {useEffect,useRef,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseBulkValidationPreview,parseBulkValidationBatch,parseExactPreview,parseExactBatch,runSafeValidationPipeline,type BulkValidationPreview,type ExactPreview} from '@/lib/aureka/bulk-validation'
const labels:Record<string,string>={validated:'Sudah tervalidasi',not_ready:'Belum siap / draft',record_review_required:'Record perlu review',missing_record_date:'Tanggal tidak tersedia',inactive_room:'Unit tidak aktif',response_pending:'Respons belum direkonsiliasi',profile_mismatch:'Profil tidak sesuai',source_warning:'Warning sumber',missing_response_evidence:'Bukti respons belum tersedia',eligible:'Layak diproses massal'}
const fmt=(n:number)=>n.toLocaleString('id-ID')
export default function SuperadminBulkValidation({year,roomId,disabled,onCompleted,onBusyChange}:{year:number;roomId:number|null;disabled:boolean;onCompleted:()=>void;onBusyChange:(busy:boolean)=>void}){
 const [preview,setPreview]=useState<BulkValidationPreview|null>(null)
 const [exact,setExact]=useState<ExactPreview|null>(null)
 const [operation,setOperation]=useState<'validate'|'exact'>('validate')
 const [loading,setLoading]=useState(false)
 const [busy,setBusy]=useState(false)
 const [reason,setReason]=useState('')
 const [done,setDone]=useState(0)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const stop=useRef(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true}},[])
 async function load(clearError=true){
  setLoading(true);if(clearError)setError('')
  try{
   const args={p_year:year,p_room:roomId}
   const [validation,reconciliation]=await Promise.all([aurekaSupabase.rpc('aureka_superadmin_validation_preview',args),aurekaSupabase.rpc('aureka_superadmin_exact_reconciliation_preview',args)])
   if(validation.error)throw validation.error
   if(reconciliation.error)throw reconciliation.error
   const p=parseBulkValidationPreview(validation.data,year,roomId),e=parseExactPreview(reconciliation.data,year,roomId)
   if(mounted.current){setPreview(p);setExact(e)}
  }catch(e){if(mounted.current){setPreview(null);setExact(null);setError(toUserFacingError(e,{fallback:'Pratinjau validasi tidak tersedia.'}))}}
  finally{if(mounted.current)setLoading(false)}
 }
 async function run(){
  if(!preview||preview.eligible===0||busy||loading||disabled||reason.trim().length<10)return
  if(!(await aurekaConfirm('Validasi hingga '+fmt(preview.eligible)+' record yang memenuhi pemeriksaan teknis pada cakupan ini. Anda bertanggung jawab atas persetujuan sumber; record draft, pending dan profil konflik tidak akan diproses. Setiap record dicatat atas akun Superadmin yang sedang login.',{title:'Validasi massal record layak?',confirmLabel:'Validasi record layak',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setOperation('validate');setBusy(true);onBusyChange(true);setDone(0);setError('');setMessage('')
  let n=0
  try{
   // Bound the number of accepted records to the explicitly approved count; recheck eligibility server-side.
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
  finally{if(mounted.current){await load(false);if(mounted.current){setBusy(false);onBusyChange(false);onCompleted()}}}
 }
 async function runExact(){
  if(!exact||exact.eligible_responses===0||busy||loading||disabled||reason.trim().length<10)return
  if(!(await aurekaConfirm('Rekonsiliasi hanya respons yang memiliki kecocokan label dan kode sumber unik dengan master aktif. Respons kosong, ambigu, dan konflik tetap ditahan. Status validasi record tidak diubah.',{title:'Rekonsiliasi otomatis aman?',confirmLabel:'Rekonsiliasi respons layak',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setOperation('exact');setBusy(true);onBusyChange(true);setDone(0);setError('');setMessage('')
  let n=0,round=0
  try{
   // Server chooses up to 150 currently eligible records; do not retry indefinitely.
   const maxRounds=Math.ceil(exact.eligible_records/150)+2
   while(n<exact.eligible_responses&&round<maxRounds&&!stop.current&&mounted.current){
    const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_exact_reconciliation_batch',{p_year:year,p_room:roomId,p_limit:150,p_reason:reason.trim()})
    if(error)throw error
    const batch=parseExactBatch(data,year,roomId,150);n+=batch.responses_changed;round++
    if(mounted.current)setDone(n)
    if(!batch.responses_changed||!batch.remaining_responses)break
   }
   if(mounted.current)setMessage(fmt(n)+' respons direkonsiliasi. Status record tetap; periksa kelayakan validasi yang terbaru.')
  }catch(e){if(mounted.current)setError(fmt(n)+' respons dikonfirmasi sebelum gangguan. '+toUserFacingError(e,{fallback:'Rekonsiliasi terhenti; muat ulang untuk melanjutkan.'}))}
  finally{if(mounted.current){await load(false);if(mounted.current){setBusy(false);onBusyChange(false);onCompleted()}}}
 }
 async function runAllSafe(){
  if(!preview||!exact||busy||loading||disabled||reason.trim().length<10||(!preview.eligible&&!exact.eligible_responses))return
  if(!(await aurekaConfirm('Rekonsiliasi respons dengan kecocokan unik, periksa ulang kelayakan server, lalu validasi hanya record siap yang lolos semua syarat. Draft, konflik profil, dan bukti tidak lengkap tetap ditahan. Tindakan dicatat atas akun Superadmin yang sedang login.',{title:'Proses semua data yang layak?',confirmLabel:'Rekonsiliasi dan validasi',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setBusy(true);onBusyChange(true);setOperation('exact');setDone(0);setError('');setMessage('')
  let reconciled=0,validated=0
  const args={p_year:year,p_room:roomId}
  try{
   const result=await runSafeValidationPipeline({exact,preview,
    stop:()=>stop.current||!mounted.current,
    reconcile:async limit=>{const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_exact_reconciliation_batch',{...args,p_limit:limit,p_reason:reason.trim()});if(error)throw error;return data},
    refresh:async()=>{const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_validation_preview',args);if(error)throw error;return data},
    validate:async limit=>{const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_validate_ready_batch',{...args,p_limit:limit,p_reason:reason.trim()});if(error)throw error;return data},
    onProgress:(phase,n)=>{if(phase==='exact')reconciled=n;else validated=n;if(mounted.current){setOperation(phase);setDone(n);setMessage(fmt(reconciled)+' respons direkonsiliasi; '+fmt(validated)+' record tervalidasi.')}}})
   if(mounted.current)setMessage(fmt(result.responsesChanged)+' respons direkonsiliasi; '+fmt(result.recordsValidated)+' record tervalidasi. '+(result.stopped?'Dihentikan setelah batch terakhir. ':'')+'Record yang tidak memenuhi syarat tetap ditahan.')
  }catch(e){if(mounted.current)setError(fmt(reconciled)+' respons dan '+fmt(validated)+' record dikonfirmasi sebelum gangguan. '+toUserFacingError(e,{fallback:'Proses terhenti; periksa pratinjau terbaru.'}))}
  finally{if(mounted.current){await load(false);if(mounted.current){setBusy(false);onBusyChange(false);onCompleted()}}}
 }
 return <section className="qrcPanel" style={{display:'grid',gap:12,padding:16,border:'1px solid var(--line,#d7e2ea)',borderRadius:12}}>
  <div><h3>Validasi massal Superadmin</h3><p>Validasi hanya record siap yang memiliki bukti respons atau bukti pengukuran terstruktur yang konsisten. Persetujuan teknis tidak menggantikan pemeriksaan klinis. Data asli dan jejak audit dipertahankan.</p></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="qrcBtn" disabled={busy||loading||disabled} onClick={()=>void load()}>{loading?'Memeriksa…':'Periksa kelayakan record'}</button>{busy&&<button type="button" className="qrcBtn" onClick={()=>{stop.current=true;setMessage('Menghentikan setelah batch aktif selesai.')}}>Hentikan setelah batch</button>}</div>
  {preview&&<><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>{[['Total',preview.total],['Layak',preview.eligible],['Sudah tervalidasi',preview.validated],['Belum layak',preview.total-preview.validated-preview.eligible]].map(([label,n])=><div key={String(label)} style={{border:'1px solid var(--line,#d7e2ea)',borderRadius:8,padding:12}}><small>{label}</small><strong style={{display:'block',fontSize:22}}>{fmt(Number(n))}</strong></div>)}</div>
   <div style={{display:'grid',gap:5}}>{preview.states.map(s=><div key={s.state} style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{labels[s.state]||s.state}</span><b>{fmt(s.count)}</b></div>)}</div>
   {exact&&<div style={{padding:12,border:'1px solid var(--line,#d7e2ea)',borderRadius:8}}><strong>{fmt(exact.eligible_responses)} respons pada {fmt(exact.eligible_records)} record cocok unik dengan master</strong><p>Rekonsiliasi respons adalah pemetaan teknis. Tidak mengubah status draft, ready, atau validated. Data kosong dan konflik tidak diberi kode tebakan.</p></div>}
   <label className="qrcField">Alasan persetujuan Superadmin (minimal 10 karakter)<textarea maxLength={500} rows={2} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Dasar persetujuan atas data sumber yang diperiksa"/></label>
   {exact&&<button className="qrcBtn success" type="button" disabled={busy||loading||disabled||(!preview.eligible&&!exact.eligible_responses)||reason.trim().length<10} onClick={()=>void runAllSafe()}>Rekonsiliasi dan validasi semua data layak</button>}
   {exact&&<button className="qrcBtn" type="button" disabled={busy||loading||disabled||exact.eligible_responses===0||reason.trim().length<10} onClick={()=>void runExact()}>{busy&&operation==='exact'?'Merekonsiliasi '+fmt(done)+' respons…':'Rekonsiliasi '+fmt(exact.eligible_responses)+' respons aman'}</button>}
   <button className="qrcBtn success" type="button" disabled={busy||loading||disabled||preview.eligible===0||reason.trim().length<10} onClick={()=>void run()}>{busy&&operation==='validate'?'Memvalidasi '+fmt(done)+' record…':'Validasi '+fmt(preview.eligible)+' record layak'}</button>
   {busy&&<progress max={Math.max(operation==='exact'?(exact?.eligible_responses??1):preview.eligible,1)} value={done} aria-label="Progres validasi massal"/>}
  </>}
  {message&&<div className="qrcSuccess" role="status">{message}</div>}{error&&<div className="qrcError" role="alert">{error}</div>}
  <small>Batch validasi maksimal 100 record; batch rekonsiliasi maksimal 150 record. Record atau respons yang sudah diproses tidak ditimpa ulang. Record konflik harus direkonsiliasi melalui alur yang tersedia. Jangan menutup halaman selama proses aktif.</small>
 </section>
}
