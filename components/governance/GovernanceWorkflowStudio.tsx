'use client'
import {useState} from 'react'
import ActionClosureEvidence from '@/components/governance/ActionClosureEvidence'
import {reviewWorkflowStages,type WorkflowReviewAction} from '@/lib/aureka/workflow-review'
type Props<T extends WorkflowReviewAction>={actions:readonly T[];scope:string;snapshot:string;busy:boolean;canProgress:(action:T)=>boolean;canEdit:(action:T)=>boolean;canEvaluate:(action:T)=>boolean;onProgress:(action:T)=>void;onEdit:(action:T)=>void;onEvaluate:(action:T)=>void}
export default function GovernanceWorkflowStudio<T extends WorkflowReviewAction>({actions,scope,snapshot,busy,canProgress,canEdit,canEvaluate,onProgress,onEdit,onEvaluate}:Props<T>){
 const [open,setOpen]=useState(false)
 const [selected,setSelected]=useState('')
 const [filter,setFilter]=useState<'all'|'incomplete'|'evaluation'>('all')
 const rows=actions.filter(a=>filter==='all'||filter==='evaluation'&&a.status==='selesai'||filter==='incomplete'&&reviewWorkflowStages(a).some(x=>!x.recorded))
 const action=rows.find(a=>a.id===selected)
 const stages=action?reviewWorkflowStages(action):[]
 return <section className="rmPanel" data-governance-workflow-studio aria-label="Workflow Studio RTL" style={{marginBlock:12,padding:14}}>
  <div className="rmSectionHead"><div><h4>Workflow Studio · PDCA/PDSA</h4><p>Tinjau tahapan, bukti dan status RTL yang sudah tersimpan, lalu buka aksi resmi sesuai kewenangan.</p></div><button type="button" className="rmButton" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup studio':'Buka studio workflow'}</button></div>
  {open&&<div className="govForm">
   <p>{scope} · Snapshot {new Date(snapshot).toLocaleString('id-ID')}. Kelengkapan isian tidak membuktikan efektivitas.</p>
   <div className="govFormRow"><label>Filter workflow<select value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setSelected('')}}><option value="all">Semua RTL</option><option value="incomplete">Tahapan belum lengkap</option><option value="evaluation">Menunggu evaluasi</option></select></label><label>RTL<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Pilih RTL</option>{rows.map(a=><option key={a.id} value={a.id}>{a.title} · {a.status}</option>)}</select></label></div>
   {!rows.length?<p role="status">Tidak ada RTL pada filter ini.</p>:!action?<p>Pilih RTL untuk meninjau workflow.</p>:<>
    <div style={{display:'grid',gap:8}}><h4>{action.title}</h4><p>Status: {action.status} · {action.improvement_method} · Penanggung jawab: {action.responsible_level||'Belum tercatat'} · Tenggat: {action.due_date||'Belum tercatat'}</p><ol style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:8,paddingLeft:20}}>{stages.map(step=><li key={step.id} style={{border:'1px solid var(--line,#dbe4ec)',borderRadius:8,padding:10,overflowWrap:'anywhere'}}><strong>{step.label}</strong><p>{step.recorded?step.text:'Belum tercatat'}</p></li>)}</ol></div>
    <ActionClosureEvidence key={action.id+'|'+snapshot} actionId={action.id} revision={0}/>
    <div className="rmActions">{canProgress(action)&&<button type="button" className="rmButton" disabled={busy} onClick={()=>onProgress(action)}>Buka form progres</button>}{canEdit(action)&&<button type="button" className="rmButton" disabled={busy} onClick={()=>onEdit(action)}>Buka form RTL</button>}{canEvaluate(action)&&<button type="button" className="rmButton" disabled={busy} onClick={()=>onEvaluate(action)}>Buka form evaluasi</button>}</div>
    <small>Studio hanya menampilkan data sumber dan membuka formulir domain existing. Konfirmasi, penyimpanan, dan audit tetap menggunakan kontrak server yang berlaku. Tidak ada perubahan otomatis atau workflow baru di luar SOP.</small>
   </>}
  </div>}
 </section>
}
