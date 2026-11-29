'use client'
import {useState} from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {resolveAuditObjectTimeline,compareRecordedAuditEvents,type AuditObjectEvent,type AuditObjectRef} from '@/lib/aureka/audit-object-timeline'
const time=(v:string)=>new Date(v).toLocaleString('id-ID')
export default function AuditObjectTimeline({rows,object,snapshot,onClose,objectLabel,actionLabel}:{rows:readonly AuditObjectEvent[];object:AuditObjectRef;snapshot:string;onClose:()=>void;objectLabel:string;actionLabel:(action:string)=>string}){
 const history=resolveAuditObjectTimeline(rows,object)
 const [first,setFirst]=useState(()=>String(history.rows[1]?.id??''))
 const [second,setSecond]=useState(()=>String(history.rows[0]?.id??''))
 const before=history.rows.find(r=>String(r.id)===first),after=history.rows.find(r=>String(r.id)===second)
 const diff=before&&after?compareRecordedAuditEvents(before,after):null
 return <AurekaModal open title="Linimasa audit objek" subtitle={objectLabel} onClose={onClose} size="xl" footer={<button className="akBtn akBtnGhost" type="button" onClick={onClose}>Tutup</button>}>
 <section data-audit-object-timeline style={{display:'grid',gap:12}}>
  <p>Riwayat baca-saja dari aureka_gov_audit_log, terbatas pada snapshot maksimal 500 peristiwa yang telah diotorisasi pada halaman Audit Log. Pencocokan menggunakan jenis dan ID objek yang persis sama, bukan nama atau potongan ID. Snapshot: {time(snapshot)}.</p>
  <p>Perbandingan di bawah hanya membandingkan metadata dua peristiwa, bukan versi record atau nilai sebelum/sesudah. Tidak dapat memulihkan atau mengubah data.</p>
  {history.invalid?<p role="alert">Identitas atau waktu peristiwa tidak konsisten. Linimasa ditahan.</p>:<>
   <p role="status">{history.rows.length} peristiwa pada snapshot ini.</p>
   <WorkspaceTableViewport dataFirst label="Peristiwa untuk objek terpilih"><table className="rmTable" data-ak-sort="off"><thead><tr><th scope="col">Waktu</th><th scope="col">Tindakan</th><th scope="col">Role tercatat</th></tr></thead><tbody>{history.rows.map(r=><tr key={r.id}><td>{time(r.created_at)}</td><td>{actionLabel(r.action)}</td><td>{r.actor_role||'Tidak tercatat'}</td></tr>)}</tbody></table></WorkspaceTableViewport>
   {history.rows.length>=2&&<>
    <div className="continuumReadGridTools"><label>Peristiwa pembanding <select value={first} onChange={e=>setFirst(e.target.value)}>{history.rows.map(r=><option key={r.id} value={r.id}>{time(r.created_at)} · {actionLabel(r.action)} · #{r.id}</option>)}</select></label><label>Peristiwa ditinjau <select value={second} onChange={e=>setSecond(e.target.value)}>{history.rows.map(r=><option key={r.id} value={r.id}>{time(r.created_at)} · {actionLabel(r.action)} · #{r.id}</option>)}</select></label></div>
    {diff?<WorkspaceTableViewport dataFirst label="Perbandingan metadata peristiwa"><table className="rmTable" data-ak-sort="off"><thead><tr><th>Metadata</th><th>Pembanding</th><th>Ditinjau</th><th>Hasil</th></tr></thead><tbody>{diff.map(r=><tr key={r.label}><th scope="row">{r.label}</th><td>{r.before??'Tidak tercatat'}</td><td>{r.after??'Tidak tercatat'}</td><td>{r.changed?'Berbeda':'Sama'}</td></tr>)}</tbody></table></WorkspaceTableViewport>:<p>Pilih dua peristiwa berbeda pada objek ini.</p>}
   </>}
  </>}
 </section>
 </AurekaModal>
}
