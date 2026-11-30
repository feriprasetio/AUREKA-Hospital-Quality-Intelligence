'use client'
import {useEffect,useState} from 'react'
import ApprovedEncounterJourney from './ApprovedEncounterJourney'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseEncounterReview,validEncounterReference,assertEncounterMutation,type EncounterReviewState} from '@/lib/aureka/canonical-encounter'
type Source={id:string;date:string|null;unit:string|null}
const labels:Record<EncounterReviewState['status'],string>={unlinked:'Belum ditautkan',pending:'Menunggu reviewer berbeda',approved:'Tautan disetujui',stale:'Bukti sumber berubah / tidak lagi memenuhi syarat'}
export default function CanonicalEncounterPanel({records,roomId}:{records:Source[];roomId:number|null}){
 const [open,setOpen]=useState(false)
 const [selected,setSelected]=useState('')
 const [revision,setRevision]=useState(0)
 const [reference,setReference]=useState('')
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [result,setResult]=useState<{key:string;data?:EncounterReviewState;error?:string}|null>(null)
 const key=JSON.stringify([selected,revision])
 const current=result?.key===key?result:undefined
 const d=current?.data
 useEffect(()=>{
  if(!open||!selected)return
  const c=new AbortController()
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.rpc('aureka_encounter_review_state',{p_record_id:selected}).abortSignal(c.signal)
   if(error)throw error
   if(!c.signal.aborted)setResult({key,data:parseEncounterReview(data,selected)})
  }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Status encounter tidak dapat dibaca.'})})}})()
  return()=>c.abort()
 },[open,selected,key])
 async function decide(action:'propose'|'approve'|'reject'|'withdraw'){
  if(!d||busy||!selected)return
  if(action==='propose'&&(!d.can_propose||!validEncounterReference(reference)))return
  if(action==='approve'&&(!d.can_review||!validEncounterReference(reference)))return
  if(action==='reject'&&!d.can_reject||action==='withdraw'&&!d.can_withdraw)return
  if(!(await aurekaConfirm(action==='propose'||action==='approve'?'Saya telah memeriksa referensi encounter asli di SIMRS, termasuk pasien serta tanggal masuk dan keluar. Ini bukan pengesahan diagnosis atau keputusan klinis.':'Status link akan diubah; jejak historis tidak dihapus.',{title:'Konfirmasi rekonsiliasi encounter',confirmLabel:'Konfirmasi',danger:action==='withdraw'})))return
  setBusy(true);setNotice('')
  const recordId=selected
  try{
   const response=action==='propose'?await aurekaSupabase.rpc('aureka_propose_canonical_encounter',{p_record_id:recordId,p_reference:reference.trim()}):await aurekaSupabase.rpc('aureka_decide_canonical_encounter',{p_record_id:recordId,p_decision:action,p_reference:action==='approve'?reference.trim():null})
   if(response.error)throw response.error
   assertEncounterMutation(response.data,recordId,action==='propose'?'pending':action==='approve'?'approved':action==='reject'?'rejected':'withdrawn')
   setNotice('Perubahan relasi encounter dikonfirmasi.')
  }catch(e){setNotice(toUserFacingError(e,{fallback:'Rekonsiliasi tidak berhasil.'}))}
  finally{setReference('');setBusy(false);setRevision(n=>n+1)}
 }
 if(!records.length)return null
 return <div className="ptLinkedSection">
  <b>Rekonsiliasi Encounter SIMRS</b>
  <p>Referensi asli harus diverifikasi secara independen oleh dua akun berwenang. Episode lokal, tanggal dan No. RM saja tidak membuktikan encounter yang sama.</p>
  <button type="button" className="prButton" disabled={busy} onClick={()=>{setOpen(v=>!v);setReference('')}} aria-expanded={open}>{open?'Tutup rekonsiliasi':'Buka rekonsiliasi encounter'}</button>
  {open&&<div style={{display:'grid',gap:8}}>
   <label>Record logbook<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setReference('');setNotice('')}}><option value="">Pilih record</option>{records.map(r=><option value={r.id} key={r.id}>{r.date||'Tanpa tanggal'} · {r.unit||'Unit tidak tercatat'} · {r.id.slice(0,8)}</option>)}</select></label>
   {selected&&!current&&<p role="status">Memeriksa sumber…</p>}
   {current?.error&&<p role="alert">{current.error}</p>}
   {d&&<><div className="ptLinkedRow"><strong>{labels[d.status]}</strong><span>Masuk {d.admission_day||'—'} · Keluar {d.discharge_day||'—'}</span><small>{d.eligible?'Identitas dan tanggal sumber memenuhi prasyarat teknis.':'Sumber belum memenuhi prasyarat teknis.'}</small>{d.canonical_id&&<small>ID encounter AUREKA: {d.canonical_id}</small>}</div>
    {d.status==='approved'&&d.canonical_id&&<ApprovedEncounterJourney key={key} recordId={selected} encounterId={d.canonical_id} roomId={roomId}/>}
    {(d.can_propose||d.can_review)&&<label>Referensi encounter dari SIMRS<input autoComplete="off" type="password" value={reference} maxLength={128} disabled={busy} onChange={e=>setReference(e.target.value)} placeholder="Masukkan identifier asli, bukan No. RM"/></label>}
    {d.can_propose&&<button type="button" className="prButton" disabled={busy||!validEncounterReference(reference)} onClick={()=>void decide('propose')}>Ajukan tautan encounter</button>}
    {d.can_review&&<button type="button" className="prButton" disabled={busy||!validEncounterReference(reference)} onClick={()=>void decide('approve')}>Cocokkan dan setujui</button>}
    {d.can_reject&&<button type="button" className="prButton" disabled={busy} onClick={()=>void decide('reject')}>Tolak usulan</button>}
    {d.can_withdraw&&<button type="button" className="prButton" disabled={busy} onClick={()=>void decide('withdraw')}>Tarik tautan</button>}
   </>}
   {notice&&<p role="status">{notice}</p>}
   {selected&&<button type="button" className="prButton" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Muat ulang</button>}
   <small>Rekonsiliasi hanya untuk record tervalidasi dengan identitas dan tanggal konsisten. Identifier disimpan dalam bentuk hash. Hasil statistik lama tidak dihitung ulang otomatis.</small>
  </div>}
 </div>
}
