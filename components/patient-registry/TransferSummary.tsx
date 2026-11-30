'use client'
import {useEffect,useState} from 'react'
import {aurekaSupabase} from '@/lib/aureka/supabase'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseTransferSummary,type TransferSummary as Summary} from '@/lib/aureka/canonical-transfer'
export default function TransferSummary({year,roomId}:{year:number;roomId:number|null}){
 const [open,setOpen]=useState(false),[rev,setRev]=useState(0)
 const [result,setResult]=useState<{key:string;data?:Summary;error?:string}|null>(null)
 const key=JSON.stringify([year,roomId,rev])
 const current=result?.key===key?result:undefined
 useEffect(()=>{if(!open)return;const c=new AbortController();void(async()=>{try{const {data,error}=await aurekaSupabase.rpc('aureka_transfer_summary',{p_year:year,p_room:roomId}).abortSignal(c.signal);if(error)throw error;if(!c.signal.aborted)setResult({key,data:parseTransferSummary(data,year,roomId)})}catch(e){if(!c.signal.aborted)setResult({key,error:toUserFacingError(e,{fallback:'Agregat transfer belum dapat dibaca.'})})}})();return()=>c.abort()},[open,key,year,roomId])
 const d=current?.data,fmt=(v:number|null)=>v===null?'—':v.toLocaleString('id-ID')
 return <section className="prPanel" style={{display:'grid',gap:8}}><h3>Perpindahan antarunit</h3><button type="button" className="prButton" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Tutup analitik transfer':'Lihat analitik transfer'}</button>
 {open&&<>{current?.error?<p role="alert">{current.error}</p>:!d?<p role="status">Memuat agregat…</p>:<><div className="pmaKpis pmaKpis3"><article><span>Transfer disetujui</span><strong>{fmt(d.transfers)}</strong></article><article><span>Encounter unik</span><strong>{fmt(d.encounters)}</strong></article><article><span>Median durasi (menit)</span><strong>{fmt(d.median_minutes)}</strong><small>Rerata: {fmt(d.mean_minutes)}</small></article></div><small>Periode berdasarkan tahun keberangkatan WIB. Filter unit mencakup asal atau tujuan dengan akses ke keduanya; total per unit tidak dapat dijumlahkan. Durasi hanya ditampilkan jika minimal lima transfer. Bukan statistik readmisi.</small></>}<button type="button" className="prButton" disabled={!current} onClick={()=>setRev(v=>v+1)}>Muat ulang</button></>}
 </section>
}
