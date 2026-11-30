'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {eventLabels,parseClinicalEventList,type ClinicalEventList,type EventKind,type ClinicalEventRow} from '@/lib/aureka/clinical-event-observations'
const labels:Record<string,string>={pending:'Menunggu telaah',approved:'Disetujui',rejected:'Ditolak',withdrawn:'Ditarik'}
export default function ClinicalEventReviewPanel({recordId,encounterId,roomId}:{recordId:string;encounterId:string;roomId:number|null}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [kind,setKind]=useState<EventKind>('visite'),[start,setStart]=useState(''),[end,setEnd]=useState(''),[staff,setStaff]=useState(''),[reference,setReference]=useState('')
 const [selected,setSelected]=useState(''),[reviewRef,setReviewRef]=useState('')
 const [result,setResult]=useState<{key:string;data?:ClinicalEventList;error?:string}|null>(null)
 const key=JSON.stringify([recordId,encounterId,roomId,rev])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_clinical_event_list',{p_record_id:recordId,p_room:roomId}).abortSignal(c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseClinicalEventList(data,recordId,encounterId)})}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Kejadian aktual belum dapat dibaca.'})})}})();return()=>c.abort()},[open,key,recordId,encounterId,roomId])
 async function propose(){
 if(busy||!start||reference.trim().length<4||(kind==='visite'?!staff.trim():!end||end<start))return
 if(!(await aurekaConfirm('Saya telah memeriksa bukti sumber asli, jenis kejadian, tanggal/jam WIB dan identitas pelaksana jika relevan. Data ini belum masuk analitik sebelum telaah independen.',{title:'Ajukan kejadian klinis',confirmLabel:'Ajukan'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_clinical_event_propose',{p_record_id:recordId,p_kind:kind,p_started_at:start,p_ended_at:kind==='visite'?null:end,p_staff_code:kind==='visite'?staff.trim():null,p_reference:reference.trim()});if(error)throw error;if(typeof data!=='string')throw new Error('Usulan tidak dikonfirmasi.');setNotice('Kejadian diajukan untuk telaah.');setStart('');setEnd('');setStaff('');setReference('');setRev(x=>x+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Usulan kejadian belum tersimpan.'}))}finally{setBusy(false)}
 }
 async function decide(row:ClinicalEventRow,decision:'approve'|'reject'|'withdraw'){
 if(busy||decision==='approve'&&reviewRef.trim().length<4)return
 if(!(await aurekaConfirm(decision==='approve'?'Saya telah memeriksa sumber asli, tanggal/jam, encounter dan dokter yang benar.':'Ubah status telaah; riwayat sumber tetap disimpan.',{title:'Telaah kejadian aktual',confirmLabel:'Konfirmasi',danger:decision!=='approve'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_clinical_event_review',{p_event_id:row.id,p_decision:decision,p_reference:decision==='approve'?reviewRef.trim():null});if(error)throw error;if(data!==row.id)throw new Error('Telaah tidak dikonfirmasi.');setNotice('Status telaah diperbarui.');setSelected('');setReviewRef('');setRev(x=>x+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Telaah belum berhasil.'}))}finally{setBusy(false)}
 }
 return <section className="ptLinkedSection" style={{display:'grid',gap:8}}>
 <b>Kejadian klinis aktual · waktu WIB</b><p>Catat bukti dari sumber asli pada encounter disetujui. Visite memakai dokter pelaksana, bukan otomatis DPJP. Jangan memasukkan No. RM atau nama pasien sebagai referensi.</p>
 <button className="prButton" type="button" disabled={busy} aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup kejadian':'Kelola kejadian aktual'}</button>
 {open&&<>{current?.error?<p role="alert">{current.error}</p>:!current?.data?<p role="status">Memuat kejadian…</p>:<>
 <label>Jenis kejadian<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as EventKind);setStart('');setEnd('');setStaff('')}}>{Object.entries(eventLabels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
 <label>{kind==='visite'?'Waktu visite aktual':'Waktu awal'}<input type="datetime-local" value={start} disabled={busy} onChange={e=>setStart(e.target.value)}/></label>
 {kind==='visite'?<label>Kode dokter pelaksana<input value={staff} disabled={busy} onChange={e=>setStaff(e.target.value)}/></label>:<label>Waktu akhir aktual<input type="datetime-local" value={end} disabled={busy} onChange={e=>setEnd(e.target.value)}/></label>}
 <label>Identifier bukti sumber<input type="password" autoComplete="off" maxLength={128} value={reference} disabled={busy} onChange={e=>setReference(e.target.value)}/></label>
 <button type="button" className="prButton" disabled={busy||!start||reference.trim().length<4||(kind==='visite'?!staff.trim():!end||end<start)} onClick={()=>void propose()}>Ajukan telaah kejadian</button>
 <p>{current.data.rows.length} dari {current.data.total} kejadian pada encounter ini.</p>
 {current.data.rows.map(row=><div className="ptLinkedRow" key={row.id}><strong>{eventLabels[row.kind]} · {row.unit}</strong><span>{row.started_at.replace('T',' ')}{row.ended_at?' – '+row.ended_at.replace('T',' '):''} WIB</span>{row.staff_name&&<span>{row.staff_name} · {row.staff_code}</span>}<small>{labels[row.status]}{!row.live?' · tautan sumber tidak lagi berlaku':''}</small>
 {row.can_review&&<><button type="button" className="prButton" disabled={busy} onClick={()=>{setSelected(row.id);setReviewRef('')}}>Telaah</button>{selected===row.id&&<><label>Identifier sumber asli<input type="password" autoComplete="off" maxLength={128} value={reviewRef} disabled={busy} onChange={e=>setReviewRef(e.target.value)}/></label><button type="button" className="prButton" disabled={busy||reviewRef.trim().length<4} onClick={()=>void decide(row,'approve')}>Setujui</button><button type="button" className="prButton" disabled={busy} onClick={()=>void decide(row,'reject')}>Tolak</button></>}</>}
 {row.can_withdraw&&<button type="button" className="prButton" disabled={busy} onClick={()=>void decide(row,'withdraw')}>Tarik kejadian</button>}</div>)}
 </>}
 {notice&&<p role="status">{notice}</p>}<button type="button" className="prButton" disabled={busy||!current} onClick={()=>setRev(x=>x+1)}>Muat ulang</button></>}
 <small>Referensi disimpan sebagai hash. Persetujuan manusia tidak sama dengan verifikasi otomatis ke SIMRS; hanya kejadian disetujui dengan tautan sumber aktif masuk agregat.</small>
 </section>
}
