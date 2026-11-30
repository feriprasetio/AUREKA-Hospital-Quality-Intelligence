'use client'
import {useState} from 'react'
import AurekaModal from '@/components/ui/AurekaModal'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import {resolveSpoRevisions,compareSpoRevisions,type SpoRevision} from '@/lib/aureka/spo-revision-comparison'
const statusLabel:Record<string,string>={draft:'Draf',pending_review:'Menunggu review',approved:'Disahkan',archived:'Diarsipkan'}
export default function SpoRevisionComparison({rows,anchor,onClose}:{rows:readonly SpoRevision[];anchor:SpoRevision;onClose:()=>void}){
 const history=resolveSpoRevisions(rows,anchor)
 const [beforeId,setBeforeId]=useState(()=>history.rows.find(r=>r.id!==anchor.id)?.id||'')
 const [afterId,setAfterId]=useState(anchor.id)
 const [onlyChanges,setOnlyChanges]=useState(true)
 const before=history.rows.find(r=>r.id===beforeId),after=history.rows.find(r=>r.id===afterId)
 const diff=before&&after?compareSpoRevisions(before,after):null
 return <AurekaModal open size="xl" title="Perbandingan revisi SPO" subtitle={anchor.document_number||'Nomor dokumen belum tercatat'} onClose={onClose} footer={<button className="akBtn akBtnGhost" type="button" onClick={onClose}>Tutup</button>}>
 <section data-spo-revision-comparison style={{display:'grid',gap:12}}>
 <p>Bandingkan dua record tersimpan dengan nomor dokumen yang sama. Status adalah status saat dibaca; dokumen draf dapat berubah. Ini bukan riwayat setiap edit, bukti hubungan induk revisi, atau fungsi pemulihan. Isi formulir yang belum disimpan tidak ikut dibandingkan.</p>
 {history.ambiguous?<p role="alert">Identitas revisi tidak unik atau record telah berubah. Muat ulang register sebelum membandingkan.</p>:history.rows.length<2?<p role="status">Belum ada dua revisi dengan nomor dokumen yang sama dalam register yang dapat dibaca.</p>:<>
 <div className="continuumReadGridTools">
 <label>Pembanding<select value={beforeId} onChange={e=>setBeforeId(e.target.value)}>{history.rows.map(r=><option key={r.id} value={r.id}>Revisi {r.revision_number} · {statusLabel[r.status]||r.status}</option>)}</select></label>
 <label>Revisi ditinjau<select value={afterId} onChange={e=>setAfterId(e.target.value)}>{history.rows.map(r=><option key={r.id} value={r.id}>Revisi {r.revision_number} · {statusLabel[r.status]||r.status}</option>)}</select></label>
 <label><input type="checkbox" checked={onlyChanges} onChange={e=>setOnlyChanges(e.target.checked)}/> Hanya perbedaan</label>
 </div>
 {diff?<><p role="status">{diff.filter(r=>r.changed).length} bagian berbeda. Perbandingan tidak menentukan kebenaran prosedur klinis.</p>
 <WorkspaceTableViewport dataFirst label="Perbandingan isi revisi SPO"><table className="rmTable" data-ak-sort="off"><thead><tr><th scope="col">Bagian</th><th scope="col">Revisi {before?.revision_number}</th><th scope="col">Revisi {after?.revision_number}</th><th scope="col">Status</th></tr></thead><tbody>{diff.filter(r=>!onlyChanges||r.changed).map(r=><tr key={r.label}><th scope="row">{r.label}</th><td style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',minWidth:180}}>{r.label==='Status tersimpan'?statusLabel[r.before]||r.before:r.before||'—'}</td><td style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',minWidth:180}}>{r.label==='Status tersimpan'?statusLabel[r.after]||r.after:r.after||'—'}</td><td>{r.changed?'Berbeda':'Sama'}</td></tr>)}</tbody></table></WorkspaceTableViewport></>:<p>Pilih dua revisi berbeda.</p>}
 </>}
 </section></AurekaModal>
}
