'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseTransferList,type TransferList,type TransferRow} from '@/lib/aureka/canonical-transfer'
const labels:Record<string,string>={pending:'Menunggu telaah',approved:'Disetujui',rejected:'Ditolak',withdrawn:'Ditarik'}
export default function TransferReviewPanel({recordId,encounterId}:{recordId:string;encounterId:string}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [destination,setDestination]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[reference,setReference]=useState('')
 const [selected,setSelected]=useState(''),[reviewRef,setReviewRef]=useState('')
 const [result,setResult]=useState<{key:string;data?:TransferList;error?:string}|null>(null)
 const key=JSON.stringify([recordId,encounterId,rev])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_transfer_list',{p_record_id:recordId}).abortSignal(c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseTransferList(data,recordId,encounterId)})}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Riwayat transfer belum dapat dibaca.'})})}})();return()=>c.abort()},[open,key,recordId,encounterId])
 const valid=!!current?.data?.candidates.some(c=>c.record_id===destination)&&!!start&&!!end&&end>=start&&reference.trim().length>=4
 async function propose(){
 if(busy||!valid)return
 if(!(await aurekaConfirm('Saya telah memeriksa bukti asli perpindahan, unit asal dan tujuan, waktu berangkat dan tiba WIB. Perpindahan tetap dalam encounter yang sama.',{title:'Ajukan transfer internal',confirmLabel:'Ajukan'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_transfer_propose',{p_from_record:recordId,p_to_record:destination,p_departed:start,p_arrived:end,p_reference:reference.trim()});if(error)throw error;if(typeof data!=='string')throw new Error('Usulan tidak dikonfirmasi.');setNotice('Transfer diajukan.');setDestination('');setStart('');setEnd('');setReference('');setRev(v=>v+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Transfer belum tersimpan.'}))}finally{setBusy(false)}
 }
 async function decide(row:TransferRow,decision:'approve'|'reject'|'withdraw'){
 if(busy||decision==='approve'&&(!row.can_review||reviewRef.trim().length<4)||decision==='reject'&&!row.can_review||decision==='withdraw'&&!row.can_withdraw)return
 if(!(await aurekaConfirm(decision==='approve'?'Saya telah memeriksa dokumen sumber dan kedua unit secara independen.':'Status transfer diubah tanpa menghapus riwayat.',{title:'Telaah transfer internal',confirmLabel:'Konfirmasi',danger:decision!=='approve'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_transfer_review',{p_id:row.id,p_decision:decision,p_reference:decision==='approve'?reviewRef.trim():null});if(error)throw error;if(data!==row.id)throw new Error('Telaah tidak dikonfirmasi.');setNotice('Status telaah diperbarui.');setSelected('');setReviewRef('');setRev(v=>v+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Telaah belum berhasil.'}))}finally{setBusy(false)}
 }
 return <section className="ptLinkedSection" style={{display:'grid',gap:8}}><b>Perpindahan internal antarunit · WIB</b><p>Unit asal mengikuti record yang dipilih. Unit tujuan harus memiliki record disetujui dalam encounter yang sama dan berada dalam cakupan akses. Riwayat mencakup kedua unit yang berizin, tidak terbatas pada unit record asal.</p>
 <button type="button" className="prButton" disabled={busy} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setReference('');setReviewRef('')}}>{open?'Tutup transfer':'Kelola transfer internal'}</button>
 {open&&<>{current?.error?<p role="alert">{current.error}</p>:!current?.data?<p role="status">Memuat transfer…</p>:<>
 {current.data.candidates.length===0?<p>Belum ada unit tujuan yang terhubung melalui encounter disetujui.</p>:<>
 <label>Unit tujuan<select disabled={busy} value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Pilih unit tujuan</option>{current.data.candidates.map(c=><option key={c.record_id} value={c.record_id}>{c.name}</option>)}</select></label>
 <label>Waktu meninggalkan unit<input type="datetime-local" disabled={busy} value={start} onChange={e=>setStart(e.target.value)}/></label>
 <label>Waktu tiba di unit tujuan<input type="datetime-local" disabled={busy} value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label>Identifier bukti asli (bukan No. RM)<input type="password" autoComplete="off" maxLength={128} disabled={busy} value={reference} onChange={e=>setReference(e.target.value)}/></label>
 <button type="button" className="prButton" disabled={busy||!valid} onClick={()=>void propose()}>Ajukan telaah transfer</button></>}
 <p>{current.data.rows.length} dari {current.data.total} perpindahan tercatat.</p>
 {current.data.rows.map(row=><div className="ptLinkedRow" key={row.id}><strong>{row.origin} → {row.destination}</strong><span>{row.departed_at.replace('T',' ')} – {row.arrived_at.replace('T',' ')} WIB</span><small>{labels[row.status]}{row.status==='approved'&&!row.live?' · sumber tidak lagi aktif':''}</small>
 {row.can_review&&<><button type="button" className="prButton" disabled={busy} onClick={()=>{setSelected(row.id);setReviewRef('')}}>Telaah</button>{selected===row.id&&<><label>Identifier bukti sumber<input type="password" autoComplete="off" maxLength={128} disabled={busy} value={reviewRef} onChange={e=>setReviewRef(e.target.value)}/></label><button type="button" className="prButton" disabled={busy||reviewRef.trim().length<4} onClick={()=>void decide(row,'approve')}>Setujui</button><button type="button" className="prButton" disabled={busy} onClick={()=>void decide(row,'reject')}>Tolak</button></>}</>}
 {row.can_withdraw&&<button type="button" className="prButton" disabled={busy} onClick={()=>void decide(row,'withdraw')}>Tarik transfer</button>}</div>)}
 </>}{notice&&<p role="status">{notice}</p>}<button type="button" className="prButton" disabled={busy||!current} onClick={()=>setRev(v=>v+1)}>Muat ulang</button></>}
 <small>Perpindahan tidak menciptakan admission atau readmisi baru. Telaah bukti oleh manusia bukan bridging otomatis SIMRS. Tautan sumber yang tidak aktif dikeluarkan dari agregat.</small>
 </section>
}
