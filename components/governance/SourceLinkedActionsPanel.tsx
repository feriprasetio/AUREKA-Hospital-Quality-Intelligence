'use client'
import {useEffect,useRef,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import type {SourceKind} from '@/lib/aureka/improvement-source-engine'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {parseLinkedSource,parseSourceActionReceipt,newSourceAction,sourceActionPayload,type LinkedSource,type SourceActionDraft} from '@/lib/aureka/source-action-creation'
export default function SourceLinkedActionsPanel(props:{sourceKind:SourceKind;sourceId:string}){
 return <SourcePanel key={props.sourceKind+':'+props.sourceId} {...props}/>
}
function SourcePanel({sourceKind,sourceId}:{sourceKind:SourceKind;sourceId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [data,setData]=useState<LinkedSource|null>(null)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [draft,setDraft]=useState<SourceActionDraft|null>(null)
 const [attempted,setAttempted]=useState(false)
 const [busy,setBusy]=useState(false)
 const request=useRef<string|null>(null)
 const locked=useRef(false)
 useEffect(()=>{
  if(!open||!sourceId)return
  const c=new AbortController()
  setData(null);setError('')
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.rpc('aureka_source_linked_actions',{p_kind:sourceKind,p_source_id:sourceId}).abortSignal(c.signal)
   if(error)throw error
   const result=parseLinkedSource(data,sourceKind,sourceId)
   if(!c.signal.aborted)setData(result)
  }catch(e){if(!c.signal.aborted)setError(toUserFacingError(e,{fallback:'RTL terkait belum dapat dibaca sesuai kewenangan.'}))}})()
  return()=>c.abort()
 },[open,sourceKind,sourceId,revision])
 function update<K extends keyof SourceActionDraft>(key:K,value:SourceActionDraft[K]){
  if(!attempted&&!busy)setDraft(d=>d?{...d,[key]:value}:null)
 }
 async function save(){
  if(!data||!draft||locked.current)return
  locked.current=true
  try{
   const payload=sourceActionPayload(draft,data)
   if(!attempted&&!(await aurekaConfirm('Simpan RTL baru beserta relasi sumber dalam satu transaksi? Status sumber tidak berubah.',{title:'Buat RTL dari sumber ini',confirmLabel:'Simpan RTL',danger:false})))return
   setBusy(true);setError('');setNotice('');setAttempted(true)
   request.current??=crypto.randomUUID()
   const {data:receipt,error}=await aurekaSupabase.rpc('aureka_create_source_action',{p_kind:sourceKind,p_source_id:sourceId,p_request_id:request.current,p_action:payload})
   if(error)throw error
   parseSourceActionReceipt(receipt,sourceKind,sourceId)
   setDraft(null);request.current=null;setAttempted(false)
   setNotice('RTL dan relasi sumber tersimpan.');setRevision(n=>n+1)
  }catch(e){setError(toUserFacingError(e,{fallback:'Penyimpanan belum dikonfirmasi. Ulangi permintaan yang sama untuk menghindari duplikasi.'}))}
  finally{locked.current=false;setBusy(false)}
 }
 const editable=!busy&&!attempted
 return <section aria-label="RTL terkait sumber ini" style={{border:'1px solid var(--line, #dbe4ec)',borderRadius:10,padding:12,marginBlock:12,display:'grid',gap:8}}>
  <button type="button" className="rmButton" disabled={busy||attempted} aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup RTL terkait':'Lihat RTL terkait sumber ini'}</button>
  {open&&<>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data&&!error?<p role="status">Memuat relasi…</p>:data&&<>{data.actions.length===0?<p>Belum ada RTL yang secara eksplisit terhubung dengan record ini.</p>:<div style={{overflowX:'auto'}}><table className="rmTable" style={{width:'100%'}}><thead><tr><th>RTL</th><th>Siklus</th><th>Status</th><th>Tenggat</th></tr></thead><tbody>{data.actions.map(a=><tr key={a.id}><td>{a.title}</td><td>{a.improvement_method}</td><td>{a.status}</td><td>{a.due_date||'—'}</td></tr>)}</tbody></table></div>}
  {data.can_create&&!draft&&<button type="button" className="rmButton primary" onClick={()=>{setDraft(newSourceAction());setError('');setNotice('')}}>+ Buat RTL dari sumber ini</button>}
  {draft&&<div className="govForm" style={{display:'grid',gap:8}}>
   <label>Judul RTL<input disabled={!editable} maxLength={4000} value={draft.title} onChange={e=>update('title',e.target.value)}/></label>
   <label>Uraian<textarea disabled={!editable} maxLength={4000} value={draft.description} onChange={e=>update('description',e.target.value)}/></label>
   <label>Metode<select disabled={!editable} value={draft.improvement_method} onChange={e=>update('improvement_method',e.target.value as SourceActionDraft['improvement_method'])}><option>PDSA</option><option>PDCA</option></select></label>
   <label>Penanggung jawab<select disabled={!editable} value={draft.responsible_level} onChange={e=>update('responsible_level',e.target.value as SourceActionDraft['responsible_level'])}><option value="KABID">Kepala bidang</option><option value="DIREKTUR">Direktur</option><option value="DEWAN_PENGAWAS">Dewan pengawas</option>{data.source_room_id!==null&&<option value="UNIT">Unit sumber</option>}</select></label>
   <label>Nama penanggung jawab<input disabled={!editable} maxLength={200} value={draft.assigned_to_name} onChange={e=>update('assigned_to_name',e.target.value)}/></label>
   <label>Tenggat<input type="date" disabled={!editable} value={draft.due_date} onChange={e=>update('due_date',e.target.value)}/></label>
   <label>Output yang diharapkan<input disabled={!editable} maxLength={4000} value={draft.expected_output} onChange={e=>update('expected_output',e.target.value)}/></label>
   {([['cycle_plan','Plan'],['cycle_do','Do'],['cycle_study_check',draft.improvement_method==='PDCA'?'Check':'Study'],['cycle_act','Act']] as const).map(([key,label])=><label key={key}>{label}<textarea disabled={!editable} rows={2} maxLength={4000} value={draft[key]} onChange={e=>update(key,e.target.value)}/></label>)}
   {attempted&&<small>Untuk mencegah duplikasi, ulangi isi yang sama jika konfirmasi penyimpanan belum diterima. Periksa daftar RTL sebelum membuat permintaan baru.</small>}
   <button type="button" className="rmButton primary" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':attempted?'Ulangi konfirmasi RTL':'Simpan RTL dan relasi'}</button>
   <button type="button" className="rmButton" disabled={busy} onClick={async()=>{if(attempted&&!(await aurekaConfirm('Pastikan daftar RTL diperiksa terlebih dahulu. Permintaan sebelumnya mungkin sudah tersimpan.',{title:'Hentikan permintaan?',confirmLabel:'Periksa daftar',danger:false})))return;setDraft(null);setAttempted(false);request.current=null;setError('');setRevision(x=>x+1)}}>Batal / periksa daftar</button>
  </div>}
  </>}
  <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}><button type="button" className="rmButton" onClick={()=>setRevision(x=>x+1)} disabled={busy||attempted||(!data&&!error)}>Muat ulang</button><small>Maksimal 100 RTL sesuai akses. Status sumber tidak berubah.</small></div>
  </>}
 </section>
}
