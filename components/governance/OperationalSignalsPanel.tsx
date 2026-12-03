'use client'
import {useEffect,useState} from 'react'
import AggregateReportStudio from '@/components/workspace/AggregateReportStudio'

import type {SupabaseClient} from '@supabase/supabase-js'
import type {NavigateFn} from '@/lib/aureka/focus'
import {parseOperationalSignals,operationalRows,episodeRows,signalBrief,type OperationalSignals} from '@/lib/aureka/operational-signals'
import {toUserFacingError} from '@/lib/ui/error-feedback'
type Props={client:SupabaseClient;roomId:number|null;year:number;mode?:'operational'|'episode';availableModules?:string[];onNavigate?:NavigateFn;onAskNara?:(prompt:string,pageContext:string)=>void}
export default function OperationalSignalsPanel({client,roomId,year,mode='operational',availableModules=[],onNavigate,onAskNara}:Props){
 const [open,setOpen]=useState(false)
 const [revision,setRevision]=useState(0)
 const [result,setResult]=useState<{key:string;data?:OperationalSignals;error?:string}|null>(null)
 const key=JSON.stringify([roomId,year,revision])
 const data=result?.key===key?result.data:undefined
 const error=result?.key===key?result.error:undefined
 useEffect(()=>{
  if(!open)return
  const c=new AbortController()
  void(async()=>{try{
   const {data,error}=await client.rpc('aureka_operational_signals',{p_year:year,p_room:roomId}).abortSignal(c.signal)
   if(error)throw error
   const parsed=parseOperationalSignals(data,year,roomId)
   if(!c.signal.aborted)setResult({key,data:parsed})
  }catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Sinyal operasional belum dapat dibaca sesuai kewenangan.'})})}})()
  return()=>c.abort()
 },[client,open,year,roomId,key])
 const title=mode==='episode'?'Integritas Episode & DPJP':'Early Warning · Pemantauan Operasional'
 const rows=data?(mode==='episode'?episodeRows(data):operationalRows(data)):[]
 const reportMetrics=rows.flatMap(r=>r.count===null?[]:[[r.label,r.count] as const])
 const reportLimit='Hanya hasil berizin yang tersedia. '+(rows.length-reportMetrics.length)+' metrik tidak tersedia dan tidak dianggap nol. Kategori dapat tumpang tindih. '+(mode==='episode'?'Kandidat kunci bukan Episode ID terverifikasi; atribusi bukan penilaian dokter.':'Sinyal administratif bukan alarm klinis; tenggat mengikuti tanggal pemeriksaan.')
 return <section className="ccSection" aria-label={title} style={{display:'grid',gap:10}}>
  <div className="ccSectionHead" style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}><h2 style={{fontSize:15,margin:0}}>{title}</h2><button className="rmButton" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup':'Tampilkan pemantauan'}</button></div>
  {open&&<div className="rmPanel" style={{padding:14,display:'grid',gap:10}}>
   <details className="workspaceUserHelp"><summary>{mode==='episode'?'Cara memeriksa catatan pasien':'Cara membaca pemantauan'}</summary><p>{mode==='episode'?'Pemeriksaan menggunakan identitas pasien serta tanggal masuk dan keluar dari logbook tervalidasi. Catatan yang cocok dapat berasal dari unit berbeda, bukan otomatis data ganda.':'Pemantauan berisi tenggat dan antrean pemeriksaan, bukan peringatan klinis. Indikator dan audit mengikuti tahun profil; risiko dan RTL mengikuti tenggat saat ini.'}</p></details>
   {error?<p role="alert">{error}</p>:!data?<p role="status">Memuat data sumber…</p>:<>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:8}}>
     {rows.map((r,i)=><div key={r.label} style={{padding:12,border:'1px solid var(--line,#dbe4ec)',borderRadius:10,display:'grid',gap:6}}><small>{r.label}</small><strong style={{fontSize:22,fontVariantNumeric:'tabular-nums'}}>{r.count===null?'—':r.count.toLocaleString('id-ID')}</strong>{r.count===null?<small>Tidak tersedia / tidak berizin</small>:mode==='operational'&&'module' in r&&onNavigate&&availableModules.includes(String(r.module))?<button className="rmIconButton" type="button" onClick={()=>onNavigate(r.module==='analytics'?'rtl':String(r.module))}>Buka modul</button>:null}</div>)}
    </div>
    {reportMetrics.length>0&&<AggregateReportStudio key={key+':'+mode} report={{title:'Draf '+title,source:'aureka_operational_signals',scope:'Tahun '+year+' · '+(roomId===null?'cakupan record berizin':'unit terpilih'),snapshot:data.as_of,method:'Hitungan agregat dari RPC yang sama dengan pemantauan.',limitation:reportLimit,metrics:reportMetrics}}/>}
    <p style={{margin:0,fontSize:12}}>Tanggal pemeriksaan {data.as_of} · Cakupan record berizin. Kategori dapat tumpang tindih. Data kosong tidak membuktikan pelayanan aman atau tidak ada masalah. {mode==='episode'?'Tanggal yang tidak lengkap termasuk episode aktif; atribusi tunggal bukan bukti tanggung jawab klinis.':''}</p>
   </>}
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button className="rmButton" type="button" disabled={!data&&!error} onClick={()=>setRevision(x=>x+1)}>Muat ulang</button>{data&&onAskNara&&<button className="rmButton primary" type="button" onClick={()=>onAskNara(signalBrief(data,mode),title+' · '+year)}>Analisis agregat dengan NARA</button>}</div>
  </div>}
 </section>
}
