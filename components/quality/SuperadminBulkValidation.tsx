'use client'
import {useEffect,useRef,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseBulkValidationPreview,parseBulkValidationBatch,parseExactPreview,parseExactBatch,finalizeEligibleRecords,type BulkValidationPreview,type ExactPreview} from '@/lib/aureka/bulk-validation'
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
 const [combined,setCombined]=useState(false)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const stop=useRef(false)
 const mounted=useRef(true)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true}},[])
 // The exact-response preview is expensive and must not gate eligible record validation.
 async function load(clearError=true){
  setLoading(true);if(clearError)setError('')
  setPreview(null);setExact(null)
  try{
   const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_validation_preview',{p_year:year,p_room:roomId})
   if(error)throw error
   const p=parseBulkValidationPreview(data,year,roomId)
   if(mounted.current)setPreview(p)
  }catch(e){if(mounted.current)setError(toUserFacingError(e,{fallback:'Pratinjau validasi tidak tersedia.'}))}
  finally{if(mounted.current)setLoading(false)}
 }
 async function loadExact(){
  if(busy||loading||disabled)return
  setLoading(true);setExact(null);setError('')
  try{
   const {data,error}=await aurekaSupabase.rpc('aureka_superadmin_exact_reconciliation_preview',{p_year:year,p_room:roomId})
   if(error)throw error
   const e=parseExactPreview(data,year,roomId)
   if(mounted.current)setExact(e)
  }catch(e){if(mounted.current)setError(toUserFacingError(e,{fallback:'Pratinjau rekonsiliasi tidak tersedia. Validasi record layak tetap dapat dijalankan.'}))}
  finally{if(mounted.current)setLoading(false)}
 }
 async function run(){
  if(!preview||preview.eligible===0||busy||loading||disabled||reason.trim().length<10)return
  if(!(await aurekaConfirm('Validasi hingga '+fmt(preview.eligible)+' record yang memenuhi pemeriksaan teknis pada cakupan ini. Anda bertanggung jawab atas persetujuan sumber; record draft, pending dan profil konflik tidak akan diproses. Setiap record dicatat atas akun Superadmin yang sedang login.',{title:'Validasi massal record layak?',confirmLabel:'Validasi record layak',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setCombined(false);setOperation('validate');setBusy(true);onBusyChange(true);setDone(0);setError('');setMessage('')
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
  stop.current=false;setCombined(false);setOperation('exact');setBusy(true);onBusyChange(true);setDone(0);setError('');setMessage('')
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
 async function runFinalization(){
  if(!preview||!exact||(!preview.eligible&&!exact.eligible_responses)||busy||loading||disabled||reason.trim().length<10)return
  if(!(await aurekaConfirm('Rekonsiliasi respons yang cocok pasti dengan master, lalu periksa ulang dan sahkan seluruh record yang memenuhi pemeriksaan teknis pada cakupan ini. Persetujuan tercatat atas akun Superadmin yang login, tanpa menunggu validator atau PIC. Konflik, data kosong, draft dan warning yang belum selesai tidak disahkan.',{title:'Finalisasi data layak?',confirmLabel:'Rekonsiliasi dan validasi',danger:false})))return
  if(!mounted.current)return
  stop.current=false;setCombined(true);setOperation('exact');setBusy(true);onBusyChange(true);setDone(0);setError('');setMessage('')
  let responses=0,records=0
  const args={p_year:year,p_room:roomId}
  const call=async(name:string,limit?:number)=>{
   const {data,error}=await aurekaSupabase.rpc(name,limit==null?args:{...args,p_limit:limit,p_reason:reason.trim()})
   if(error)throw error
   return data
  }
  try{
   const result=await finalizeEligibleRecords(preview,exact,{
    exactBatch:limit=>call('aureka_superadmin_exact_reconciliation_batch',limit),
    validationPreview:()=>call('aureka_superadmin_validation_preview'),
    validateBatch:limit=>call('aureka_superadmin_validate_ready_batch',limit),
    shouldStop:()=>stop.current||!mounted.current,
    onProgress:p=>{responses=p.responses;records=p.records;if(mounted.current){setOperation(p.phase);setDone(p.phase==='exact'?p.responses:p.records);setMessage(fmt(responses)+' respons direkonsiliasi · '+fmt(records)+' record disahkan.')}},
   })
   if(mounted.current)setMessage(fmt(result.responses)+' respons direkonsiliasi · '+fmt(result.records)+' record disahkan. '+(stop.current?'Dihentikan setelah batch aktif. ':'')+'Periksa sisa hambatan pada pratinjau terbaru.')
  }catch(e){if(mounted.current)setError(fmt(responses)+' respons dan '+fmt(records)+' record dikonfirmasi sebelum gangguan. '+toUserFacingError(e,{fallback:'Finalisasi terhenti; muat ulang pratinjau.'}))}
  finally{if(mounted.current){await load(false);if(mounted.current){setBusy(false);setCombined(false);onBusyChange(false);onCompleted()}}}
 }
 return <section className="qrcPanel" style={{display:'grid',gap:12,padding:16,border:'1px solid var(--line,#d7e2ea)',borderRadius:12}}>
  <div><h3>Validasi massal Superadmin</h3><p>Validasi hanya record siap yang memiliki bukti respons atau bukti pengukuran terstruktur yang konsisten. Persetujuan teknis tidak menggantikan pemeriksaan klinis. Data asli dan jejak audit dipertahankan. Periksa kelayakan record terlebih dahulu; pemeriksaan rekonsiliasi respons terpisah dan tidak wajib untuk mengesahkan record yang sudah layak.</p></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="qrcBtn" disabled={busy||loading||disabled} onClick={()=>void load()}>{loading?'Memeriksa…':'Periksa kelayakan record'}</button><button type="button" className="qrcBtn" disabled={busy||loading||disabled||!preview} onClick={()=>void loadExact()}>Periksa rekonsiliasi respons</button>{busy&&<button type="button" className="qrcBtn" onClick={()=>{stop.current=true;setMessage('Menghentikan setelah batch aktif selesai.')}}>Hentikan setelah batch</button>}</div>
  {preview&&<><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>{[['Total',preview.total],['Layak',preview.eligible],['Sudah tervalidasi',preview.validated],['Belum layak',preview.total-preview.validated-preview.eligible]].map(([label,n])=><div key={String(label)} style={{border:'1px solid var(--line,#d7e2ea)',borderRadius:8,padding:12}}><small>{label}</small><strong style={{display:'block',fontSize:22}}>{fmt(Number(n))}</strong></div>)}</div>
   <div style={{display:'grid',gap:5}}>{preview.states.map(s=><div key={s.state} style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{labels[s.state]||s.state}</span><b>{fmt(s.count)}</b></div>)}</div>
   {exact&&<div style={{padding:12,border:'1px solid var(--line,#d7e2ea)',borderRadius:8}}><strong>{fmt(exact.eligible_responses)} respons pada {fmt(exact.eligible_records)} record cocok unik dengan master</strong><p>Rekonsiliasi respons adalah pemetaan teknis. Tidak mengubah status draft, ready, atau validated. Data kosong dan konflik tidak diberi kode tebakan.</p></div>}
   <label className="qrcField">Alasan persetujuan Superadmin (minimal 10 karakter)<textarea maxLength={500} rows={2} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Dasar persetujuan atas data sumber yang diperiksa"/></label>
   {exact&&<button className="qrcBtn primary" type="button" disabled={busy||loading||disabled||(!exact.eligible_responses&&!preview.eligible)||reason.trim().length<10} onClick={()=>void runFinalization()}>{busy&&combined?'Finalisasi berlangsung…':'Rekonsiliasi & validasi seluruh data layak'}</button>}
   {exact&&<button className="qrcBtn" type="button" disabled={busy||loading||disabled||exact.eligible_responses===0||reason.trim().length<10} onClick={()=>void runExact()}>{busy&&!combined&&operation==='exact'?'Merekonsiliasi '+fmt(done)+' respons…':'Rekonsiliasi '+fmt(exact.eligible_responses)+' respons aman'}</button>}
   <button className="qrcBtn success" type="button" disabled={busy||loading||disabled||preview.eligible===0||reason.trim().length<10} onClick={()=>void run()}>{busy&&!combined&&operation==='validate'?'Memvalidasi '+fmt(done)+' record…':'Validasi '+fmt(preview.eligible)+' record layak'}</button>
   {busy&&!combined&&<progress max={Math.max(operation==='exact'?(exact?.eligible_responses??1):preview.eligible,1)} value={done} aria-label="Progres validasi massal"/>}
  </>}
  {message&&<div className="qrcSuccess" role="status">{message}</div>}{error&&<div className="qrcError" role="alert">{error}</div>}
  <small>Batch validasi maksimal 100 record; batch rekonsiliasi maksimal 150 record. Record atau respons yang sudah diproses tidak ditimpa ulang. Record konflik harus direkonsiliasi melalui alur yang tersedia. Jangan menutup halaman selama proses aktif.</small>
 </section>
}
