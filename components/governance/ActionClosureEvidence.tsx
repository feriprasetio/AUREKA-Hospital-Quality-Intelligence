'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseClosureEvidence,type ClosureEvidence} from '@/lib/aureka/action-closure-evidence'
export default function ActionClosureEvidence({actionId,revision}:{actionId:string;revision:number}){
 const [result,setResult]=useState<{key:string;data?:ClosureEvidence;error?:string}|null>(null)
 const [refresh,setRefresh]=useState(0)
 const key=JSON.stringify([actionId,revision,refresh])
 const current=result?.key===key?result:undefined
 useEffect(()=>{const c=new AbortController();void(async()=>{try{
 const {data,error}=await aurekaSupabase.rpc('aureka_action_closure_evidence',{p_action_id:actionId}).abortSignal(c.signal)
 if(error)throw error
 if(!c.signal.aborted)setResult({key,data:parseClosureEvidence(data,actionId)})
 }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Bukti efektivitas belum dapat dibaca.'})})}})();return()=>c.abort()},[key,actionId])
 const d=current?.data
 return <section className="rmPanel" style={{padding:12,display:'grid',gap:8}}>
 <h4>Jejak bukti dan efektivitas RTL</h4>
 {!current?<p role="status">Memeriksa bukti…</p>:current.error?<p role="alert">{current.error}</p>:d&&<>
 <p>Status {d.status} · metode {d.method} · {d.sources_visible}/{d.sources_total} sumber dapat dibaca.</p>
 {d.sources_unavailable>0&&<p role="status">{d.sources_unavailable} relasi aktif tidak tersedia atau di luar izin baca; bukan berarti tidak pernah ditautkan.</p>}
 {d.sources_inactive>0&&<p role="status">{d.sources_inactive} sumber berstatus tidak aktif.</p>}
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:6}}>{([['Plan',d.cycle.plan],['Do',d.cycle.do],[d.method==='PDCA'?'Check':'Study',d.cycle.study_check],['Act',d.cycle.act],['Target output',d.expected_output],['Bukti tindakan',d.action_evidence]] as [string,boolean][]).map(([label,ok])=><div key={label} style={{padding:8,border:'1px solid var(--line,#dbe4ec)',borderRadius:6}}><small>{label}</small><strong style={{display:'block'}}>{ok?'Tercatat':'Belum tercatat'}</strong></div>)}</div>
 <p>{d.evaluation?'Evaluasi terakhir: '+d.evaluation.result+' · '+d.evaluation.decision+' · '+(d.evaluation.has_evidence?'bukti terlampir':'tanpa tautan bukti'):'Belum ada evaluasi efektivitas tercatat.'}</p>
 {d.closure_review_required&&<p role="status"><b>Perlu telaah penutupan:</b> RTL berstatus terverifikasi tetapi bukti, siklus, sumber atau keputusan evaluasi belum memenuhi pemeriksaan kelengkapan.</p>}
 <small>Pemeriksaan ini tidak menetapkan efektivitas klinis dan tidak mengubah status RTL.</small>
 </>}
 <button type="button" className="rmButton" disabled={!current} onClick={()=>setRefresh(n=>n+1)}>Perbarui bukti</button>
 </section>
}
