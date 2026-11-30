'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseRiskEffectiveness,type RiskEffectiveness} from '@/lib/aureka/clinical-journey-control'
export default function RiskControlEffectivenessPanel({riskId}:{riskId:string}){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [data,setData]=useState<RiskEffectiveness|null>(null)
 const [error,setError]=useState('')
 useEffect(()=>{
  if(!open)return
  const c=new AbortController();setData(null);setError('')
  void(async()=>{try{
   const {data,error}=await aurekaSupabase.rpc('aureka_risk_control_effectiveness',{p_risk_id:riskId}).abortSignal(c.signal)
   if(error)throw error
   const parsed=parseRiskEffectiveness(data,riskId)
   if(!c.signal.aborted)setData(parsed)
  }catch(e){if(!c.signal.aborted)setError(toUserFacingError(e,{fallback:'Evaluasi lintas modul belum dapat dimuat.'}))}})()
  return()=>c.abort()
 },[open,riskId,revision])
 return <section style={{display:'grid',gap:10,padding:12,border:'1px solid var(--line,#dbe4ec)',borderRadius:10}}>
 <div className="rmSectionHead"><div><h4>Efektivitas pengendalian lintas modul</h4><p>Relasi risiko, FMEA, RTP, dan evaluasi RTL. Skor aktual tidak diturunkan otomatis dari status pekerjaan.</p></div><button type="button" className="rmButton" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Tutup':'Lihat evaluasi'}</button></div>
 {open&&<>{error?<p role="alert">{error}</p>:!data?<p role="status">Memuat bukti pengendalian…</p>:<>
 <div className="rmPlanFacts"><div><span>Baseline</span><b>{data.baseline}</b></div><div><span>Residual tercatat</span><b>{data.residual??'Belum dinilai'}</b></div><div><span>FMEA</span><b>{data.fmea_count}</b></div><div><span>RTP</span><b>{data.plans.length}</b></div><div><span>RTL dievaluasi</span><b>{data.evaluated_count}/{data.action_count}</b></div><div><span>Evaluasi efektif</span><b>{data.effective_count}</b></div></div>
 {data.plans.length>0&&<div className="rmTableWrap"><table className="rmTable"><thead><tr><th>RTP</th><th>Status</th><th>Target likelihood</th><th>Target impact</th></tr></thead><tbody>{data.plans.map(p=><tr key={p.id}><td>{p.plan_code}</td><td>{p.status}</td><td>{p.target_likelihood??'—'}</td><td>{p.target_impact??'—'}</td></tr>)}</tbody></table></div>}
 {data.actions.length?<div className="rmTableWrap"><table className="rmTable"><thead><tr><th>RTL / metode</th><th>Relasi sumber</th><th>Status</th><th>Evaluasi terakhir</th><th>Keputusan</th></tr></thead><tbody>{data.actions.map(a=><tr key={a.id}><td>{a.title} · {a.improvement_method}</td><td>{[...new Set(a.sources.map(s=>s.kind))].join(', ')}</td><td>{a.status}</td><td>{a.result||'Belum dievaluasi'}</td><td>{a.decision||'—'}{a.evaluated_at&&<small className="rmCellSmall">{new Date(a.evaluated_at).toLocaleDateString('id-ID',{timeZone:'Asia/Pontianak'})}</small>}</td></tr>)}</tbody></table></div>:<p>Belum ada RTL dengan relasi eksplisit pada risiko, FMEA atau RTP ini.</p>}
 <small>RTL yang memiliki beberapa relasi dihitung satu kali. Evaluasi terbaru digunakan sebagai bukti telaah. Residual belum dinilai tetap kosong; tidak dikurangi karena RTL ditutup.</small>
 </>}
 <button type="button" className="rmButton" disabled={!data&&!error} onClick={()=>setRevision(x=>x+1)}>Muat ulang</button></>}
 </section>
}
