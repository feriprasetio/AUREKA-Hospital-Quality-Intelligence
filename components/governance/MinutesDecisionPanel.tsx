'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseMinutesWorkspace,type MinutesWorkspace} from '@/lib/aureka/minutes-decision'
export default function MinutesDecisionPanel({meetingId}:{meetingId:string}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [result,setResult]=useState<{key:string;data?:MinutesWorkspace;error?:string}|null>(null)
 const [summary,setSummary]=useState(''),[decisions,setDecisions]=useState(''),[decision,setDecision]=useState(''),[action,setAction]=useState('')
 const key=JSON.stringify([meetingId,rev])
 const current=result?.key===key?result:undefined
 const d=current?.data
 const final=d?.revisions.find(r=>r.current_final)
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_minutes_workspace',{p_meeting_id:meetingId}).abortSignal(c.signal);if(error)throw error;const parsed=parseMinutesWorkspace(data,meetingId);if(!c.signal.aborted){setResult({key,data:parsed});setSummary(parsed.minutes?.summary??'');setDecisions(parsed.minutes?.decisions_json.join('\n')??'');setDecision('');setAction('')}}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Notulen belum dapat dibaca.'})})}})();return()=>c.abort()},[open,key,meetingId])
 const items=decisions.split('\n').map(s=>s.trim()).filter(Boolean)
 const valid=summary.trim().length>=5&&summary.trim().length<=16000&&items.length>=1&&items.length<=50&&items.every(x=>x.length>=5&&x.length<=2000)
 const dirty=summary!==(d?.minutes?.summary??'')||JSON.stringify(items)!==JSON.stringify(d?.minutes?.decisions_json??[])
 async function save(command:'save'|'finalize'|'revise'){
 if(!d||busy||command==='save'&&!valid||command==='finalize'&&(dirty||!d.minutes||!!d.minutes.finalized_at)||command==='revise'&&!final)return
 if(command!=='save'&&!(await aurekaConfirm(command==='finalize'?'Finalisasi keputusan tersimpan? Versi akan dikunci sebagai riwayat.':'Buka draf revisi baru? Versi final dan tautan keputusan terdahulu tidak dihapus.',{title:'Pengendalian notulen',confirmLabel:'Konfirmasi'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_minutes_save',{p_meeting_id:meetingId,p_command:command,p_summary:command==='save'?summary:null,p_decisions:command==='save'?items:null,p_expected_at:d.minutes?.updated_at??null});if(error)throw error;if(typeof data!=='string')throw new Error('Perubahan belum dikonfirmasi.');setNotice('Notulen diperbarui.');setRev(v=>v+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Notulen belum tersimpan.'}))}finally{setBusy(false)}
 }
 async function link(){
 if(!final||busy||!decision||!action||final.links.some(l=>l.decision_no===Number(decision))||!d?.actions.some(a=>a.id===action))return
 if(!(await aurekaConfirm('Tautkan keputusan dari versi final aktif ke RTL yang sudah ada? Tidak membuat RTL baru.',{title:'Tautkan keputusan',confirmLabel:'Tautkan'})))return
 setBusy(true);setNotice('')
 try{const {data,error}=await aurekaSupabase.rpc('aureka_minutes_link_decision',{p_meeting_id:meetingId,p_revision_id:final.id,p_decision_no:Number(decision),p_action_id:action});if(error)throw error;if(data!==true)throw new Error('Tautan belum dikonfirmasi.');setNotice('Keputusan tertaut.');setRev(v=>v+1)}catch(e){setNotice(toUserFacingError(e,{fallback:'Tautan keputusan belum berhasil.'}))}finally{setBusy(false)}
 }
 return <section style={{display:'grid',gap:8,border:'1px solid var(--line)',borderRadius:12,padding:12}}>
 <h3>Notulen terstruktur dan keputusan → RTL</h3><p>Catat keputusan resmi dari dokumen sumber. Berkas unggahan dan draf tidak dianggap notulen final. RTL umum rapat tetap terpisah dari keputusan final yang ditautkan.</p>
 <button type="button" className="secSecondaryButton" disabled={busy} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup notulen':'Kelola notulen final'}</button>
 {open&&<>{current?.error?<p role="alert">{current.error}</p>:!d?<p role="status">Memuat notulen…</p>:<>
 <p>Status: <strong>{final?'Final · revisi '+final.revision_no:d.minutes?'Draf':'Belum ada notulen'}</strong></p>
 <label>Ringkasan rapat<textarea rows={4} maxLength={16000} disabled={busy||!!final} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
 <label>Keputusan (satu per baris)<textarea rows={5} disabled={busy||!!final} value={decisions} onChange={e=>setDecisions(e.target.value)}/></label>
 {!final?<><button type="button" className="secSecondaryButton" disabled={busy||!valid} onClick={()=>void save('save')}>Simpan draf</button><button type="button" className="secPrimaryButton" disabled={busy||dirty||!d.minutes||!valid} onClick={()=>void save('finalize')}>Finalisasi notulen tersimpan</button></>:<>
 <button type="button" className="secSecondaryButton" disabled={busy} onClick={()=>void save('revise')}>Buka draf revisi baru</button>
 <label>Keputusan belum tertaut<select disabled={busy} value={decision} onChange={e=>setDecision(e.target.value)}><option value="">Pilih keputusan</option>{final.decisions_json.map((x,i)=>({x,i:i+1})).filter(x=>!final.links.some(l=>l.decision_no===x.i)).map(x=><option key={x.i} value={x.i}>{x.i}. {x.x}</option>)}</select></label>
 <label>RTL rapat yang tersedia<select disabled={busy} value={action} onChange={e=>setAction(e.target.value)}><option value="">Pilih RTL yang sudah ada</option>{d.actions.map(a=><option key={a.id} value={a.id}>{a.title} · {a.status}</option>)}</select></label>
 <button type="button" className="secPrimaryButton" disabled={busy||!decision||!action} onClick={()=>void link()}>Tautkan keputusan final ke RTL</button>
 <small>Jika belum ada RTL, buat melalui panel RTL terkait rapat, lalu muat ulang notulen. Tidak ada pembuatan otomatis dari draf.</small></>}
 <h4>Riwayat revisi final (maks. 30)</h4>
 {d.revisions.map(r=><details key={r.id}><summary>Revisi {r.revision_no} · {r.current_final?'Final aktif':'Historis'} · {new Date(r.finalized_at).toLocaleString('id-ID')}</summary><p>{r.summary}</p><ol>{r.decisions_json.map((x,i)=>{const l=r.links.find(a=>a.decision_no===i+1);return <li key={i}>{x}<br/><small>{l?l.title?(l.title+' · '+l.status+(l.active?'':' · relasi rapat tidak aktif')):'RTL tertaut di luar cakupan':'Belum tertaut'}</small></li>})}</ol></details>)}
 </>}{notice&&<p role="status">{notice}</p>}<button type="button" className="secSecondaryButton" disabled={busy||!current} onClick={()=>setRev(v=>v+1)}>Muat ulang (buang edit belum tersimpan)</button></>}
 </section>
}
