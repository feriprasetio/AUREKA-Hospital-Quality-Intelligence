'use client'
import {useEffect,useState,useRef} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseIndicatorReview,type IndicatorReview,type ReviewRow} from '@/lib/aureka/indicator-review-links'
import type {IndicatorResult} from '@/lib/aureka/quality-results-engine'
const labels={pending:'Menunggu telaah',approved:'Disetujui',rejected:'Ditolak',withdrawn:'Ditarik'}
export default function IndicatorReviewPanel({results}:{results:readonly IndicatorResult[]}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const [kind,setKind]=useState<'risk'|'training'>('risk'),[risk,setRisk]=useState(''),[rationale,setRationale]=useState('')
 const [result,setResult]=useState<{key:string;data?:IndicatorReview;error?:string}|null>(null)
 const lock=useRef(false)
 const key=JSON.stringify([selected,query,rev])
 const current=result?.key===key?result:undefined
 const d=current?.data
 const official=results.find(r=>r.profile.id===selected)
 const gap=!!official&&official.validatedRecords>0&&official.observations>0&&official.targetMet===false
 useEffect(()=>{if(!open||!selected)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_indicator_review_workspace',{p_indicator_id:selected,p_search:query}).abortSignal(c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseIndicatorReview(data,selected)})}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Kajian belum dapat dibaca sesuai kewenangan.'})})}})();return()=>c.abort()},[open,key,selected,query])
 const valid=!!d&&rationale.trim().length>=10&&rationale.trim().length<=2000&&(kind==='risk'?d.risk_allowed&&d.risks.some(x=>x.id===risk):d.training_allowed&&gap)
 async function propose(){
 if(!valid||lock.current)return
 lock.current=true
 try{if(!(await aurekaConfirm(kind==='risk'?'Ajukan pemetaan target indikator ke risiko yang sudah ada. Tidak ada perubahan skor risiko.':'Ajukan kajian kebutuhan pelatihan berdasarkan hasil tervalidasi yang ditampilkan. Penilaian manusia tetap diperlukan; jadwal tidak dibuat otomatis.',{title:'Ajukan kajian indikator',confirmLabel:'Ajukan'})))return
 setBusy(true);setNotice('')
 const {data,error}=await aurekaSupabase.rpc('aureka_indicator_review_propose',{p_indicator_id:selected,p_kind:kind,p_risk_id:kind==='risk'?risk:null,p_rationale:rationale.trim()});if(error)throw error;if(typeof data!=='string')throw new Error('Usulan belum dikonfirmasi.')
 setNotice('Kajian diajukan.');setRationale('');setRisk('');setRev(v=>v+1)
 }catch(e){setNotice(toUserFacingError(e,{fallback:'Kajian belum tersimpan.'}))}finally{lock.current=false;setBusy(false)}
 }
 async function decide(row:ReviewRow,decision:'approve'|'reject'|'withdraw'){
 if(lock.current||(decision==='approve'&&(!row.can_review||!row.live||(row.kind==='training'&&!gap)))||(decision==='reject'&&!row.can_review)||(decision==='withdraw'&&!row.can_withdraw))return
 lock.current=true
 try{if(!(await aurekaConfirm(decision==='approve'?'Saya telah memeriksa definisi, periode, target dan alasan kajian secara independen. Persetujuan bukan perubahan skor atau jadwal.':'Ubah status kajian dan pertahankan riwayat.',{title:'Telaah kajian indikator',confirmLabel:'Konfirmasi',danger:decision!=='approve'})))return
 setBusy(true);setNotice('')
 const {data,error}=await aurekaSupabase.rpc('aureka_indicator_review_decide',{p_id:row.id,p_decision:decision});if(error)throw error;if(data!==row.id)throw new Error('Telaah belum dikonfirmasi.');setNotice('Status kajian diperbarui.');setRev(v=>v+1)
 }catch(e){setNotice(toUserFacingError(e,{fallback:'Telaah belum berhasil.'}))}finally{lock.current=false;setBusy(false)}
 }
 return <section className="qraPanel" style={{display:'grid',gap:8}}><h3>Kajian indikator → risiko dan kebutuhan pelatihan</h3><p>Pengelola PMKP / ADMIN. Pemetaan memakai versi profil dan target resmi, bukan skor risiko baru. Kebutuhan pelatihan diajukan setelah telaah hasil resmi.</p>
 <button type="button" className="qraBtn" disabled={busy} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup kajian':'Kelola kajian lintas modul'}</button>
 {open&&<><label>Indikator<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setRisk('');setRationale('');setNotice('');setSearch('');setQuery('')}}><option value="">Pilih indikator</option>{results.filter(r=>typeof r.profile.id==='string').map(r=><option key={r.profile.id} value={r.profile.id}>{r.profile.code} · {r.profile.title} · {r.profile.unit_name||'Unit '+r.profile.room_id}</option>)}</select></label>
 {selected&&(!current?<p role="status">Memuat kajian…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <p>Versi {d.version} · Target {d.target_text||'belum tersedia'} · Hasil resmi: {official?.observations&&official.targetMet!==null?(official.targetMet?'Memenuhi target':'Belum memenuhi target'):'Belum dapat dinilai'}</p>
 <label>Jenis kajian<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as 'risk'|'training');setRisk('');setRationale('')}}><option value="risk">Pemetaan indikator ke risiko</option><option value="training">Usulan kebutuhan IHT</option></select></label>
 {kind==='risk'?<>{!d.risk_allowed?<p>Target numerik atau akses risiko belum tersedia.</p>:<><label>Cari risiko<input disabled={busy} value={search} onChange={e=>setSearch(e.target.value)}/></label><button type="button" className="qraBtn" disabled={busy} onClick={()=>{setRisk('');setQuery(search.trim());setRev(v=>v+1)}}>Cari risiko berizin</button><label>Risiko<select value={risk} disabled={busy} onChange={e=>setRisk(e.target.value)}><option value="">Pilih risiko (maks. 50)</option>{d.risks.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label></>}</>:<p>{d.training_allowed&&gap?'Hasil tervalidasi belum memenuhi target; periksa apakah penyebabnya memang kesenjangan kompetensi.':'Usulan memerlukan sumber respons tervalidasi dan gap target pada hasil resmi.'}</p>}
 <label>Alasan kajian<textarea value={rationale} maxLength={2000} rows={3} disabled={busy} onChange={e=>setRationale(e.target.value)} placeholder="Jelaskan hubungan dengan risiko atau kebutuhan kompetensi; tanpa identitas pasien."/></label>
 <button type="button" className="qraBtn" disabled={busy||!valid} onClick={()=>void propose()}>Ajukan telaah</button>
 <h4>Riwayat kajian ({d.rows.length} dari {d.total})</h4>
 {d.rows.map(row=><div key={row.id} style={{border:'1px solid var(--line)',borderRadius:8,padding:10}}><strong>{row.kind==='risk'?row.risk_label:'Kebutuhan IHT'} · {labels[row.status]}</strong><p>Versi {row.profile_version}{!row.live?' · sumber berubah / tidak aktif':''}</p><p>{row.rationale}</p>{row.can_review&&<><button type="button" className="qraBtn" disabled={busy||!row.live||(row.kind==='training'&&!gap)} onClick={()=>void decide(row,'approve')}>Setujui</button><button type="button" className="qraBtn" disabled={busy} onClick={()=>void decide(row,'reject')}>Tolak</button></>}{row.can_withdraw&&<button type="button" className="qraBtn" disabled={busy} onClick={()=>void decide(row,'withdraw')}>Tarik</button>}</div>)}
 <small>Target numerik diambil dari profil; tidak membuat formula KRI baru. Gap pelatihan ditampilkan oleh engine resmi di klien; backend memeriksa ketersediaan respons tervalidasi, bukan menghitung ulang gap. Persetujuan merupakan keputusan manusia, bukan bukti efektivitas atau kompetensi.</small>
 </>)}
 {notice&&<p role="status">{notice}</p>}<button type="button" className="qraBtn" disabled={busy||!selected} onClick={()=>setRev(v=>v+1)}>Muat ulang</button></>}
 </section>
}
