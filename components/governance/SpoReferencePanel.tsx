'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {spoKinds,parseSpoHistory,parseSpoCandidates,type ReferenceHistory,type ReferenceCandidate,type TargetKind} from '@/lib/aureka/spo-reference-history'
export default function SpoReferencePanel({sopId,status}:{sopId:string;status:string}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [kind,setKind]=useState<TargetKind>('indicator'),[search,setSearch]=useState(''),[selected,setSelected]=useState('')
 const [catalog,setCatalog]=useState<{kind:TargetKind;search:string;rows:ReferenceCandidate[]}|null>(null)
 const [result,setResult]=useState<{key:string;data?:ReferenceHistory;error?:string}|null>(null)
 const key=JSON.stringify([sopId,rev])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_spo_reference_history',{p_sop_id:sopId}).abortSignal(c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseSpoHistory(data,sopId)})}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Riwayat referensi SPO belum tersedia.'})})}})();return()=>c.abort()},[open,key,sopId])
 const candidates=catalog?.kind===kind&&catalog.search===search?catalog.rows:[]
 async function lookup(){
 if(busy||status!=='approved')return
 setBusy(true);setNotice('');setCatalog(null);setSelected('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_spo_reference_catalog',{p_sop_id:sopId,p_kind:kind,p_search:search.trim()});if(error)throw error;setCatalog({kind,search,rows:parseSpoCandidates(data,sopId,kind)})}catch(e){setNotice(toUserFacingError(e,{fallback:'Target tidak dapat dimuat.'}))}finally{setBusy(false)}
 }
 async function change(k:TargetKind,id:string,active:boolean){
 if(busy||active&&(!candidates.some(c=>c.source_id===id)||status!=='approved'))return
 if(!(await aurekaConfirm(active?'Tautkan revisi SPO yang disahkan ini ke target terpilih? Tidak ada perubahan definisi indikator atau keputusan klinis.':'Tarik referensi aktif? Riwayat revisi dan relasi sebelumnya dipertahankan.',{title:'Referensi versi SPO',confirmLabel:active?'Tautkan':'Tarik',danger:!active})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_set_spo_reference',{p_sop_id:sopId,p_kind:k,p_target_id:id,p_active:active});if(error)throw error;if(data!==true)throw new Error('Perubahan tidak dikonfirmasi.');setNotice(active?'Referensi versi tersimpan.':'Referensi ditarik.');setSelected('');setRev(v=>v+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Perubahan referensi belum berhasil.'}))}finally{setBusy(false)}
 }
 return <section style={{display:'grid',gap:8,padding:12,border:'1px solid var(--line)',borderRadius:10,marginBlock:12}}>
 <h3>Referensi versi SPO lintas modul</h3><p>Referensi menunjuk revisi ini, bukan otomatis revisi terbaru. Snapshot isi pada saat penautan tersimpan secara privat.</p>
 <button type="button" className="spoButton spoButtonSecondary" disabled={busy} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup referensi':'Lihat referensi dan riwayat'}</button>
 {open&&<>{!current?<p role="status">Memuat riwayat…</p>:current.error?<p role="alert">{current.error}</p>:current.data&&<>
 {status==='approved'&&<div style={{display:'grid',gap:8}}><label>Domain tujuan<select disabled={busy} value={kind} onChange={e=>{setKind(e.target.value as TargetKind);setCatalog(null);setSelected('')}}>{Object.entries(spoKinds).filter(([k])=>k!=='action').map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Cari target<input disabled={busy} value={search} onChange={e=>{setSearch(e.target.value);setCatalog(null);setSelected('')}}/></label><button type="button" className="spoButton spoButtonSecondary" disabled={busy} onClick={()=>void lookup()}>Cari target berizin</button>
 {catalog&&<label>Target<select value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}><option value="">Pilih dari {candidates.length} hasil (maks. 50)</option>{candidates.map(c=><option key={c.source_id} value={c.source_id}>{c.label} · {c.source_status}</option>)}</select></label>}
 <button type="button" className="spoButton spoButtonPrimary" disabled={busy||!candidates.some(c=>c.source_id===selected)} onClick={()=>void change(kind,selected,true)}>Tautkan versi SPO</button></div>}
 {status!=='approved'&&<p>Referensi klinis baru hanya dapat ditambahkan ke SPO yang disahkan.</p>}
 <p>{current.data.rows.length} dari {current.data.total} referensi berizin.</p>
 {current.data.rows.length===0?<p>Belum ada riwayat referensi versi.</p>:<div style={{overflowX:'auto'}}><table className="rmTable"><thead><tr><th>Target</th><th>Revisi saat ditautkan</th><th>Status relasi</th><th>Aksi</th></tr></thead><tbody>{current.data.rows.map(r=><tr key={r.id}><td>{spoKinds[r.target_kind]} · {r.label}</td><td>{r.revision||'—'} · {r.status_at_link}</td><td>{r.withdrawn_at?'Ditarik':r.content_matches?'Aktif · isi sama':'Aktif · isi berubah, periksa ulang'}</td><td>{!r.withdrawn_at&&r.target_kind!=='action'&&<button type="button" className="spoButton spoButtonSecondary" disabled={busy} onClick={()=>void change(r.target_kind as TargetKind,r.target_id,false)}>Tarik</button>}{r.target_kind==='action'&&'Kelola melalui relasi RTL'}</td></tr>)}</tbody></table></div>}
 <small>Referensi bukan bukti kepatuhan, bukan pemetaan otomatis Clinical Pathway, dan tidak menggantikan penilaian versi yang berlaku. Arsip tidak menghapus riwayat. Referensi RTL ditangkap saat relasi dibuat; muat ulang setelah perubahan.</small></>}
 {notice&&<p role="status">{notice}</p>}<button type="button" className="spoButton spoButtonSecondary" disabled={busy||!current} onClick={()=>setRev(v=>v+1)}>Muat ulang</button></>}
 </section>
}
