'use client'
import {useState} from 'react'
import {GOVERNANCE_WORKFLOW_VERSION,governanceWorkflowReview,workflowActionCandidates,type WorkflowAction} from '@/lib/aureka/governance-workflow-review'
type Action=WorkflowAction&{title:string;room_name:string|null;assigned_to_name:string|null;responsible_level:string}
type Mode='edit'|'progress'|'evaluate'
const labels={edit:'Buka editor RTL',progress:'Buka formulir progres',evaluate:'Buka formulir evaluasi'}
export default function GovernanceWorkflowStudio({rows,snapshot,scope,canManage,canProgress,canEvaluate,busy,onOpen}:{rows:readonly Action[];snapshot:string;scope:string;canManage:boolean;canProgress:(a:Action)=>boolean;canEvaluate:boolean;busy:boolean;onOpen:(id:string,mode:Mode)=>void}){
 const [selected,setSelected]=useState('')
 const [reviewed,setReviewed]=useState('')
 const [opened,setOpened]=useState(false)
 const matching=rows.filter(a=>a.id===selected)
 const action=matching.length===1?matching[0]:null
 const review=action?governanceWorkflowReview(action):null
 const candidates=action?workflowActionCandidates(action,{manage:canManage,progress:canProgress(action),evaluate:canEvaluate}):[]
 const accepted=!!action&&reviewed===JSON.stringify([snapshot,scope,action])
 return <details data-governance-workflow-studio onToggle={e=>setOpened(e.currentTarget.open)} className="arcticReportStudio">
 <summary>Workflow Studio · PDCA/PDSA v{GOVERNANCE_WORKFLOW_VERSION}</summary>
 {opened&&<section style={{display:'grid',gap:10}} aria-label="Workflow review RTL">
 <p>Tinjau tahapan dan status RTL dari RPC aureka_gov_program_list. Scope: {scope}. Snapshot: {new Date(snapshot).toLocaleString('id-ID')}. Ini preflight baca-saja, bukan penetapan efektivitas, persetujuan atau eksekusi otomatis.</p>
 <label>RTL dalam cakupan <select value={selected} onChange={e=>{setSelected(e.target.value);setReviewed('')}}><option value="">Pilih tindak lanjut</option>{rows.map((a,i)=><option key={a.id+'|'+i} value={a.id}>{a.title} · {a.status}</option>)}</select></label>
 {!rows.length?<p role="status">Tidak ada RTL dalam cakupan.</p>:selected&&!action?<p role="alert">Identitas RTL tidak unik atau tidak tersedia.</p>:null}
 {action&&review&&<>
 <p><strong>{action.title}</strong> · {review.method||'Metode tidak tersedia'} · Status tersimpan: {action.status}. Penanggung jawab: {action.assigned_to_name||action.room_name||action.responsible_level||'Belum tercatat'}.</p>
 <ol>{review.stages.map(s=><li key={s.id}><strong>{s.label}</strong> · {s.documented?'Dokumentasi tersedia':'Belum terdokumentasi'}</li>)}</ol>
 <p>{review.missing} tahap belum terdokumentasi. Output: {review.hasOutput?'Tercatat':'Belum tercatat'}. Tautan bukti: {review.hasEvidence?'Tercatat, belum diperiksa':'Belum tercatat'}. Evaluasi: {review.hasEvaluation?'Metadata tercatat':'Belum tercatat'}. Kelengkapan teks bukan bukti tahap selesai.</p>
 {(!review.method||!review.validStatus)&&<p role="alert">Metode atau status tidak dikenali. Alur ditahan.</p>}
 <label><input type="checkbox" checked={accepted} disabled={!review.method||!review.validStatus||busy} onChange={e=>setReviewed(e.target.checked?JSON.stringify([snapshot,scope,action]):'')}/> Saya telah meninjau metadata sumber dan memahami batasan preflight.</label>
 <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{candidates.map(mode=><button key={mode} className="rmButton" type="button" disabled={!accepted||busy} onClick={()=>onOpen(action.id,mode)}>{labels[mode]}</button>)}</div>
 {!candidates.length&&<p role="status">Tidak ada tindakan lanjutan yang tersedia pada status dan hak akses ini.</p>}
 <p>Formulir sumber tetap melakukan konfirmasi dan validasi server; tidak ada mutasi atau perubahan status dari studio ini.</p>
 </>}
 </section>}
 </details>
}
