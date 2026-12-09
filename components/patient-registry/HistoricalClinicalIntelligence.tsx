'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import AsyncStatePanel from '@/components/AsyncStatePanel'
import CanonicalEncounterCoverage from '@/components/patient-registry/CanonicalEncounterCoverage'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseClinicalCaseMix,parseHistoricalReconciliation,type CaseMix,type Reconciliation} from '@/lib/aureka/historical-clinical-intelligence'
type Mode='reconciliation'|'icd'|'case-mix'
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:2})
const labels:Record<string,string>={source_unique:'Kunci pasien dan tanggal tunggal',identity_unverified:'Identitas belum cocok',conflicting_dates:'Tanggal sumber bertentangan',incomplete_dates:'Tanggal masuk/keluar belum lengkap',invalid_sequence:'Tanggal keluar mendahului masuk',repeated_key:'Kunci berulang; belum digabung',source_exact:'DPJP cocok eksplisit dengan master',missing:'DPJP tidak tercatat',conflicting_source:'Nama DPJP antar sumber bertentangan',master_unmatched_or_ambiguous:'Belum cocok atau ambigu pada master',existing_conflict:'Bertentangan dengan atribusi sebelumnya'}
export default function HistoricalClinicalIntelligence({roomId,year,mode,compact=false,searchQuery=''}:{roomId:number|null;year:number;mode:Mode;compact?:boolean;searchQuery?:string}){
 const [open,setOpen]=useState(mode!=='reconciliation')
 const matchesSearch = (row: { code: string; title: string | null }) => searchQuery.trim().toLowerCase().split(/\s+/).every(term => (row.code + ' ' + (row.title ?? '')).toLowerCase().includes(term))
 const [revision,setRevision]=useState(0)
 const [state,setState]=useState<{key:string;data?:CaseMix|Reconciliation;error?:string}|null>(null)
 const key=JSON.stringify([roomId,year,mode,revision])
 const current=state?.key===key?state:undefined
 useEffect(()=>{
  if(!open)return
  const c=new AbortController()
  void(async()=>{try{
   const {data,error}=await readWithDeadline(signal=>aurekaSupabase.rpc(mode==='reconciliation'?'aureka_historical_reconciliation':'aureka_multidiagnosis_case_mix',{p_year:year,p_room:roomId}).abortSignal(signal),c.signal)
   if(error)throw error
   const parsed=mode==='reconciliation'?parseHistoricalReconciliation(data,year,roomId):parseClinicalCaseMix(data,year,roomId)
   if(!c.signal.aborted)setState({key,data:parsed})
  }catch(e){if(!c.signal.aborted)setState({key,error:e instanceof ReadDeadlineError?e.message:toUserFacingError(e,{fallback:'Analitik historis belum dapat dimuat.'})})}})()
  return()=>c.abort()
 },[open,roomId,year,mode,key])
 const rec=current?.data&&'episode_verified' in current.data?current.data:null
 const mix=current?.data&&'top_codes' in current.data?current.data:null
 return <section className="prPanel" style={{display:'grid',gap:12,padding:14}}>
 <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><h3>{mode==='reconciliation'?'Rekonsiliasi episode dan DPJP':mode==='icd'?'Diagnosis individual dan ICD-10':'Case Mix · diagnosis, unit dan LOS'}</h3>{mode==='reconciliation'&&<button type="button" className="prButton" onClick={()=>setOpen(v=>!v)}>{open?'Tutup':'Lihat hasil rekonsiliasi'}</button>}</div>
 {open&&<>{current?.error?<AsyncStatePanel state="error" title="Analitik belum tersedia" description={current.error} onRetry={()=>setRevision(v=>v+1)} compact/>:!current?.data?<AsyncStatePanel state="loading" title="Memuat analisis" description="Mengambil agregat diagnosis sesuai unit dan tahun. Jika pembacaan gagal, Anda dapat mencoba lagi." compact/>:null}
 {rec&&<>
 <CanonicalEncounterCoverage roomId={roomId} year={year}/>
 <div className="pmaKpis pmaKpis3">{[['Catatan lama',rec.records],['Identitas perawatan cocok dengan sumber',rec.episode_verified],['DPJP cocok dengan master',rec.dpjp_verified]].map(([label,n])=><article key={String(label)}><span>{label}</span><strong>{fmt(n as number|null)}</strong></article>)}</div>
 <p>Record siap validasi {fmt(rec.ready)} · tervalidasi {fmt(rec.validated)}. Pencocokan sumber tidak mengubah status logbook. Episode ID lokal bukan identitas Encounter SIMRS.</p>
 <div className="pmaGrid">{[rec.episode_states,rec.dpjp_states].map((rows,i)=><div key={i} className="prPanel"><h4>{i===0?'Status kunci episode':'Status DPJP'}</h4>{rows?rows.map(r=><div className="pmaQualityRow" key={r.state}><span>{labels[r.state]||r.state}</span><b>{fmt(r.count)}</b>{rec.records>0&&<progress max={rec.records} value={r.count}/>}</div>):<p>Hak akses kinerja SDM diperlukan.</p>}</div>)}</div>
 </>}
 {mix&&<>
 <div className="pmaNote"><b>Data sementara.</b> Termasuk draf dan data siap validasi. Kode usulan belum menjadi kode diagnosis resmi.</div><details className="workspaceUserHelp"><summary>Cara membaca angka</summary><p>Catatan nonarsip dapat memuat lebih dari satu diagnosis. Lama rawat dihitung berdasarkan selisih hari kalender pada catatan dengan identitas perawatan yang cocok secara tunggal pada sumber. Angka ini bukan skor keparahan atau hasil penyesuaian risiko.</p></details>
 {!compact&&<div className="pmaKpis pmaKpis3">{[['Jumlah catatan',mix.records],['Catatan dengan diagnosis',mix.records_with_terms],['Istilah diagnosis',mix.terms],['Catatan dengan beberapa diagnosis',mix.records_multi_diagnosis],['Catatan dengan kode ICD-10 usulan',mix.coded_records],['Catatan dengan lebih dari satu kode',mix.multi_code_records]].map(([label,n])=><article key={String(label)}><span>{label}</span><strong>{fmt(Number(n))}</strong></article>)}</div>}
 {!compact&&<div className="pmaGrid"><section className="prPanel"><h4>Status kode diagnosis</h4>{[['Tervalidasi coder',mix.validated_terms],['Usulan kode',mix.proposed_terms],['Perlu pemeriksaan',mix.context_review_terms],['Belum dipetakan',mix.unmapped_terms]].map(([label,n])=><div className="pmaQualityRow" key={String(label)}><span>{label}</span><b>{fmt(Number(n))}</b>{mix.terms>0&&<progress max={mix.terms} value={Number(n)}/>}</div>)}</section><section className="prPanel"><h4>Kelengkapan data perawatan</h4><p>{fmt(mix.closed_source_verified)} record dengan Episode ID lokal dan tanggal lengkap. {fmt(mix.records-mix.records_with_terms)} record tidak menghasilkan istilah yang dapat dianalisis, termasuk diagnosis kosong atau dokumen yang perlu review.</p><details className="workspaceUserHelp"><summary>Ketentuan kelompok diagnosis</summary><p>Kelompok ICD-10 ditampilkan jika terdapat minimal lima catatan. Statistik lama rawat memerlukan minimal lima catatan perawatan yang cocok dengan sumber. Urutan teks diagnosis tidak menentukan diagnosis utama.</p></details></section></div>}
 <h4>{mode==='icd'?'Diagnosis menurut kode ICD-10 usulan':'Profil case mix menurut ICD-10'}</h4>
 {mix.top_codes.some(matchesSearch)?<WorkspaceTableViewport className="prTableWrap" label="Rincian agregat diagnosis"><table className="prTable" data-ak-cards="off"><thead><tr><th>Kode</th><th>Judul kode</th><th>Catatan</th><th>Tervalidasi</th><th>Usulan</th>{mode==='case-mix'&&<><th>Jumlah data lama rawat</th><th>Rerata LOS</th><th>Median (P25–P75)</th></>}</tr></thead><tbody>{mix.top_codes.filter(matchesSearch).map(r=><tr key={r.code}><td><b>{r.code}</b></td><td>{r.title||'—'}</td><td>{fmt(r.n)}</td><td>{fmt(r.validated_n)}</td><td>{fmt(r.proposed_n)}</td>{mode==='case-mix'&&<><td>{fmt(r.closed_n)}</td><td>{fmt(r.mean_los)}</td><td>{r.median_los===null?'—':fmt(r.median_los)+' ('+fmt(r.p25_los)+'–'+fmt(r.p75_los)+')'}</td></>}</tr>)}</tbody></table></WorkspaceTableViewport>:<p>Belum ada kelompok diagnosis yang sesuai.</p>}
 {mode==='case-mix'&&<><h4>Diagnosis menurut unit pelayanan</h4>{mix.unit_groups.length?<WorkspaceTableViewport className="prTableWrap" label="Rincian agregat diagnosis"><table className="prTable" data-ak-cards="off"><thead><tr><th>Unit</th><th>Kode</th><th>Catatan</th><th>Jumlah data lama rawat</th><th>Rerata LOS (hari)</th></tr></thead><tbody>{mix.unit_groups.map(r=><tr key={r.unit+'|'+r.code}><td>{r.unit}</td><td>{r.code}</td><td>{fmt(r.n)}</td><td>{fmt(r.closed_n)}</td><td>{fmt(r.mean_los)}</td></tr>)}</tbody></table></WorkspaceTableViewport>:<p>Belum ada kelompok dengan data yang cukup.</p>}<h4>Diagnosis menurut kelompok usia</h4><p>{fmt(mix.age_known_closed)} dari {fmt(mix.closed_source_verified)} episode sumber terverifikasi memiliki tanggal lahir dan usia masuk yang dapat dihitung. Usia tidak diimputasi pada data kosong.</p>{mix.age_groups.length?<WorkspaceTableViewport className="prTableWrap" label="Rincian agregat diagnosis"><table className="prTable" data-ak-cards="off"><thead><tr><th>Umur (tahun)</th><th>Kode</th><th>Episode</th><th>Rerata LOS</th></tr></thead><tbody>{mix.age_groups.map(r=><tr key={r.band+'|'+r.code}><td>{r.band}</td><td>{r.code}</td><td>{fmt(r.n)}</td><td>{fmt(r.mean_los)}</td></tr>)}</tbody></table></WorkspaceTableViewport>:<p>Belum ada strata umur dan ICD-10 yang memenuhi ambang.</p>}<details className="workspaceUserHelp"><summary>Batas perbandingan antarunit</summary><p>Perbandingan antarunit belum memperhitungkan perbedaan tingkat risiko pasien. Diagnosis sekunder dapat tumpang tindih; jumlah baris bukan jumlah pasien.</p></details></>}
 </>}
 <button type="button" className="prButton" disabled={!current} onClick={()=>setRevision(v=>v+1)}>Muat ulang</button>
 </>}
 </section>
}
