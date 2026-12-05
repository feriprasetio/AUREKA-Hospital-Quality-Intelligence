'use client'
import WorkspaceTableViewport from '@/components/workspace/WorkspaceTableViewport'
import ClinicalEventSummary from './ClinicalEventSummary'
import { useEffect,useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { parseCarePattern,doctorsForCarePattern,type CarePattern } from '@/lib/aureka/care-pattern-engine'
import {readWithDeadline,ReadDeadlineError} from '@/lib/ui/read-deadline'
import { toUserFacingError } from '@/lib/ui/error-feedback'
const dayNames=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu']
const fmt=(x:number|null)=>x===null?'—':x.toLocaleString('id-ID')
function Distribution({rows,total}:{rows:{label:string;count:number}[];total:number}){
  return total>0?<div>{rows.map(r=><div className="pmaQualityRow" key={r.label}><span>{r.label}</span><b>{fmt(r.count)}</b><progress max={total} value={r.count} aria-label={r.label}/></div>)}</div>:<p className="prEmpty">Belum ada data yang dapat ditampilkan.</p>
}
export default function PatientCarePatternPanel({room,year,mode}:{room:string;year:string;mode:'visite'|'pemulangan'}){
  // Operational analytics include ready source records by default; official-only remains selectable.
  const [ready,setReady]=useState(true)
  const [revision,setRevision]=useState(0)
  const request=JSON.stringify([room,year,ready,revision])
  const [state,setState]=useState<{request:string;data?:CarePattern;error?:string}|null>(null)
  const data=state?.request===request?state.data:undefined
  const error=state?.request===request?state.error:undefined
  const loading=state?.request!==request
  const doctors=data?doctorsForCarePattern(data,mode):[]
  useEffect(()=>{
    const controller=new AbortController()
    const scope={room:room?Number(room):null,year:Number(year),ready}
    void (async()=>{
      try{
        const {data,error}=await readWithDeadline(signal=>aurekaSupabase.rpc('aureka_care_pattern_summary',{p_room:scope.room,p_year:scope.year,p_include_ready:scope.ready}).abortSignal(signal),controller.signal)
        if(error)throw error
        const parsed=parseCarePattern(data,scope)
        if(!controller.signal.aborted)setState({request,data:parsed})
      }catch(e){if(!controller.signal.aborted)setState({request,error:e instanceof ReadDeadlineError?e.message:toUserFacingError(e,{fallback:'Pola perawatan belum tersedia. Periksa akses dan koneksi.'})})}
    })()
    return()=>controller.abort()
  },[request,room,year,ready])
  return <section style={{display:'grid',gap:12}}>
    <div className="prPanel prFilters">
      <label>Status data<select value={ready?'ready':'validated'} onChange={e=>setReady(e.target.value==='ready')}><option value="validated">Tervalidasi</option><option value="ready">Termasuk siap validasi</option></select></label>
      <button className="prButton" type="button" disabled={loading} onClick={()=>setRevision(v=>v+1)}>Muat ulang</button>
    </div>
    {ready&&<div className="pmaNote" role="status"><b>Data sementara.</b> Termasuk catatan siap validasi; bukan hasil resmi OPPE atau publikasi.</div>}
    {data&&!ready&&data.records===0&&<div className="pmaNote" role="status">Belum ada data tervalidasi pada pilihan ini. <button type="button" className="prButton" onClick={()=>setReady(true)}>Lihat data sementara</button></div>}
    {loading&&<div className="prPanel prEmpty" role="status">Memuat pola perawatan…</div>}
    {error&&<div className="prAlert" role="alert">{error}</div>}
    <ClinicalEventSummary key={year+":"+room+":"+mode} year={Number(year)} roomId={room?Number(room):null} mode={mode==='visite'?'visite':'discharge'}/>
    {data&&<>
      <div className="pmaKpis pmaKpis3">
        <article><span>Catatan perawatan</span><strong>{fmt(data.records)}</strong><small>Termasuk siap validasi: {fmt(data.ready_records)}</small></article>
        {mode==='visite'?<>
          <article><span>Catatan visite dokter</span><strong>{fmt(data.visit_source_records)}</strong><small>Berdasarkan profil indikator visite</small></article>
          <article><span>Catatan visite yang dapat dihitung</span><strong>{fmt(data.visit_classified)}</strong><small>Sudah lolos pemeriksaan</small></article>
        </>:<>
          <article><span>Tanggal keluar valid</span><strong>{fmt(data.discharge_dated)}</strong><small>Dari {fmt(data.discharge_source_records)} catatan dengan data keluar</small></article>
          <article><span>Jam keluar dapat dianalisis</span><strong>{fmt(data.discharge_timed)}</strong><small>Hanya jam keluar yang tercatat</small></article>
        </>}
      </div>
      {mode==='visite'?<div className="prPanel"><h3>Distribusi kategori visite</h3><details className="workspaceUserHelp"><summary>Cara membaca kategori visite</summary><p>Rentang jam pada sumber bukan waktu visite aktual. Hari libur dan dokter pengganti tidak otomatis dianggap gagal.</p></details><Distribution rows={data.visit_categories} total={data.visit_classified}/></div>:<div className="pmaGrid"><section className="prPanel"><h3>Hari pemulangan</h3><Distribution total={data.discharge_dated} rows={data.discharge_days.map(r=>({label:dayNames[r.day-1],count:r.count}))}/></section><section className="prPanel"><h3>Jam keluar yang tercatat</h3><details className="workspaceUserHelp"><summary>Cara menghitung jam keluar</summary><p>Waktu WIB. Catatan yang hanya berisi tanggal atau jam 00.00 yang berpotensi berasal dari penyesuaian otomatis tidak digunakan.</p></details><Distribution total={data.discharge_timed} rows={data.discharge_hours.map(r=>({label:String(r.hour).padStart(2,'0')+'.00',count:r.count}))}/></section></div>}
      <section className="prPanel"><h3>Profil menurut DPJP</h3>
        {!data.named_allowed?<p className="prEmpty">Rincian per dokter memerlukan hak akses kinerja SDM.</p>:<>
          <p>{fmt(data.attributed_records)} catatan terhubung dengan satu DPJP.</p><details className="workspaceUserHelp"><summary>Ketentuan rincian dokter</summary><p>Hanya kelompok dengan sedikitnya lima catatan relevan ditampilkan. DPJP berasal dari catatan tersimpan atau nama yang cocok secara jelas dengan daftar dokter. Nama yang tidak unik dikecualikan. Kecocokan ini bukan validasi OPPE.</p></details>
          {doctors.length?<WorkspaceTableViewport className="prTableWrap" label="Profil DPJP"><table className="prTable"><thead><tr><th>DPJP</th>{mode==='visite'?<><th>Observasi visite</th><th>06.00–14.00</th><th>Setelah 14.00</th></>:<><th>Tanggal keluar</th><th>Jam keluar tercatat</th></>}</tr></thead><tbody>{doctors.map(d=><tr key={d.staff_id}><td>{d.name}</td>{mode==='visite'?<><td>{fmt(d.visite_n)}</td><td>{fmt(d.visit_regular)}</td><td>{fmt(d.visit_late)}</td></>:<><td>{fmt(d.discharge_n)}</td><td>{fmt(d.clock_n)}</td></>}</tr>)}</tbody></table></WorkspaceTableViewport>:<p className="prEmpty">Belum ada atribusi dokter yang memenuhi syarat.</p>}
        </>}
      </section>
      <details className="workspaceUserHelp"><summary>Batas penggunaan data</summary><p>Angka dihitung per catatan logbook, bukan per pasien berbeda. Jam keluar bukan waktu keputusan pulang. Analisis ini bukan peringkat dokter dan tidak membuktikan hubungan sebab akibat. Respons visite yang belum lolos pemeriksaan tidak dihitung.</p></details>
    </>}
  </section>
}
