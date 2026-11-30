'use client'
import {useState} from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {resolveAuditActivity,auditActivityMetadata,type AuditActivityEvent} from '@/lib/aureka/audit-object-activity'
export default function AuditObjectActivity({rows,anchorId,objectLabel,snapshot,onClose,labelAction}:{rows:readonly AuditActivityEvent[];anchorId:number;objectLabel:string;snapshot:string;onClose:()=>void;labelAction:(value:string)=>string}){
 const result=resolveAuditActivity(rows,anchorId)
 const [beforeId,setBefore]=useState(()=>result.events.find(r=>r.id!==anchorId)?.id??0)
 const [afterId,setAfter]=useState(anchorId)
 const before=result.events.find(r=>r.id===beforeId),after=result.events.find(r=>r.id===afterId)
 const diff=before&&after?auditActivityMetadata(before,after):null
 const time=(v:string)=>new Date(v).toLocaleString('id-ID')
 return <AurekaModal open title="Riwayat aktivitas objek" subtitle={objectLabel} onClose={onClose} size="xl" footer={<button className="akBtn akBtnGhost" type="button" onClick={onClose}>Tutup</button>}>
 <section data-audit-object-activity style={{display:'grid',gap:12}}>
 <p>Peristiwa tercatat untuk jenis dan ID objek yang sama dalam maksimum 500 catatan yang telah diotorisasi oleh RPC Audit Log. Snapshot: {time(snapshot)}. Riwayat ini mungkin tidak lengkap; peristiwa bukan salinan versi record. Tidak tersedia pemulihan atau penghapusan sejarah.</p>
 {result.ambiguous?<p role="alert">Riwayat ditahan karena metadata peristiwa tidak konsisten.</p>:!result.events.length?<p role="status">Tidak ada riwayat objek yang dapat dibandingkan dalam hasil ini.</p>:<>
 <WorkspaceTableViewport dataFirst label="Linimasa aktivitas objek"><table className="rmTable" data-ak-sort="off"><thead><tr><th>Waktu</th><th>Tindakan</th><th>Role tercatat</th></tr></thead><tbody>{result.events.map(r=><tr key={r.id}><td>{time(r.created_at)}</td><td>{labelAction(r.action)}</td><td>{r.actor_role||'Tidak tercatat'}</td></tr>)}</tbody></table></WorkspaceTableViewport>
 {result.events.length>=2&&<>
 <h4>Bandingkan metadata dua peristiwa</h4>
 <p>Perbandingan ini hanya menunjukkan metadata audit yang tersedia, bukan diff nilai record sebelum dan sesudah.</p>
 <div className="continuumReadGridTools"><label>Peristiwa A<select value={beforeId} onChange={e=>setBefore(Number(e.target.value))}>{result.events.map(r=><option key={r.id} value={r.id}>{time(r.created_at)} · {labelAction(r.action)} · #{r.id}</option>)}</select></label><label>Peristiwa B<select value={afterId} onChange={e=>setAfter(Number(e.target.value))}>{result.events.map(r=><option key={r.id} value={r.id}>{time(r.created_at)} · {labelAction(r.action)} · #{r.id}</option>)}</select></label></div>
 {diff?<WorkspaceTableViewport dataFirst label="Perbandingan metadata aktivitas"><table className="rmTable" data-ak-sort="off"><thead><tr><th>Metadata</th><th>A</th><th>B</th><th>Perbedaan</th></tr></thead><tbody>{diff.map(r=><tr key={r.label}><th scope="row">{r.label}</th><td>{r.before==null?'Tidak tercatat':r.label==='Waktu'?time(r.before):r.label==='Tindakan tercatat'?labelAction(r.before):r.before}</td><td>{r.after==null?'Tidak tercatat':r.label==='Waktu'?time(r.after):r.label==='Tindakan tercatat'?labelAction(r.after):r.after}</td><td>{r.changed?'Berbeda':'Sama'}</td></tr>)}</tbody></table></WorkspaceTableViewport>:<p>Pilih dua peristiwa berbeda.</p>}
 </>}
 </>}
 </section></AurekaModal>
}
