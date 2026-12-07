'use client'
import {useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {aurekaConfirm} from '@/components/ui/aurekaConfirm'
import {toUserFacingError} from '@/lib/ui/error-feedback'
import {parseBulkValidationPreview,parseExactPreview,finalizeEligibleRecords,type BulkValidationPreview,type ExactPreview} from '@/lib/aureka/bulk-validation'

const fmt=(n:number)=>n.toLocaleString('id-ID')
const reason='Persetujuan massal Statistisi PMKP melalui tombol khusus; pemeriksaan kelayakan teknis server.'
type Props={client:SupabaseClient;userId:string;defaultYear:number;onCompleted:()=>void}
type Snapshot={validation:BulkValidationPreview;exact:ExactPreview}
export default function PmkpPersonalValidation({client,userId,defaultYear,onCompleted}:Props){
 const [allowed,setAllowed]=useState(false),[year,setYear]=useState(defaultYear),[busy,setBusy]=useState(false),[summary,setSummary]=useState<Snapshot|null>(null),[message,setMessage]=useState(''),[error,setError]=useState('')
 const mounted=useRef(false),stop=useRef(false),running=useRef(false)
 useEffect(()=>{
  mounted.current=true;stop.current=false;setAllowed(false)
  let active=true
  void client.rpc('aureka_pmkp_mass_validation',{p_operation:'access'}).then(({data,error})=>{
   if(active&&mounted.current)setAllowed(!error&&data===true)
  },()=>{if(active&&mounted.current)setAllowed(false)})
  return()=>{active=false;mounted.current=false;stop.current=true}
 },[client,userId])
 async function request(operation:'preview'|'reconcile'|'validate',selectedYear:number,limit?:number){
  const {data,error}=await client.rpc('aureka_pmkp_mass_validation',{p_operation:operation,p_year:selectedYear,...(limit===undefined?{}:{p_limit:limit,p_reason:reason})})
  if(error)throw error
  return data
 }
 async function preview(selectedYear:number):Promise<Snapshot>{
  const result=await request('preview',selectedYear)
  if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('Pratinjau server tidak valid.')
  return {validation:parseBulkValidationPreview(result.validation,selectedYear,null),exact:parseExactPreview(result.exact,selectedYear,null)}
 }
 async function run(){
  if(!allowed||running.current||!Number.isInteger(year)||year<2000||year>2100)return
  running.current=true;stop.current=false;setBusy(true);setError('');setMessage('Memeriksa seluruh unit…');setSummary(null)
  let reconciled=0,validated=0
  try{
   const initial=await preview(year)
   if(!mounted.current||stop.current)return
   setSummary(initial)
   const {validation,exact}=initial
   if(!validation.eligible&&!exact.eligible_responses){setMessage('Tidak ada data yang memenuhi syarat proses massal. Record yang belum layak tetap ditahan.');return}
   const accepted=await aurekaConfirm('Seluruh unit, tahun '+year+'. '+fmt(exact.eligible_responses)+' respons cocok unik dan '+fmt(validation.eligible)+' record saat ini layak divalidasi. Setelah rekonsiliasi, server memeriksa kembali kelayakan. Draft, konflik, dan bukti belum lengkap tidak disahkan. Saya menyetujui tindakan ini atas kewenangan saya sebagai Statistisi PMKP.',{title:'Validasi seluruh data mutu yang layak?',confirmLabel:'Setujui dan jalankan',cancelLabel:'Batal'})
   if(!accepted||!mounted.current||stop.current){if(mounted.current)setMessage('Dibatalkan; tidak ada batch yang dijalankan.');return}
   const result=await finalizeEligibleRecords(validation,exact,{
    shouldStop:()=>stop.current||!mounted.current,
    exactBatch:limit=>request('reconcile',year,limit),
    validationPreview:async()=>(await preview(year)).validation,
    validateBatch:limit=>request('validate',year,limit),
    onProgress:progress=>{reconciled=progress.responses;validated=progress.records;if(mounted.current)setMessage(fmt(reconciled)+' respons direkonsiliasi · '+fmt(validated)+' record tervalidasi.')}})
   if(!mounted.current)return
   setMessage(fmt(result.responses)+' respons direkonsiliasi · '+fmt(result.records)+' record tervalidasi. '+(stop.current?'Dihentikan setelah batch aktif.':'Pemrosesan batch selesai.'))
   const latest=await preview(year)
   if(mounted.current)setSummary(latest)
  }catch(e){if(mounted.current)setError(fmt(reconciled)+' respons dan '+fmt(validated)+' record telah dikonfirmasi sebelum gangguan. '+toUserFacingError(e,{fallback:'Proses terhenti. Periksa pratinjau terbaru sebelum mencoba lagi.'}))}
  finally{running.current=false;if(mounted.current){setBusy(false);if(reconciled||validated)onCompleted()}}
 }
 if(!allowed)return null
 return <details data-pmkp-formal-disclosure><summary>Arsip pengesahan formal (opsional untuk capaian internal)</summary><section className="adPanel" data-pmkp-personal-validation aria-label="Validasi khusus Statistisi PMKP">
  <div className="adPanelHead"><div><h2>Validasi data mutu AUREKA</h2><p>Statistisi PMKP · Seluruh unit rumah sakit · Tahun {year}</p></div></div>
  <div className="adControls adValidationControls">
   <label>Tahun data <input aria-label="Tahun validasi seluruh unit" type="number" min={2000} max={2100} value={Number.isFinite(year)?year:''} disabled={busy} onChange={e=>{setYear(e.currentTarget.valueAsNumber);setSummary(null);setMessage('');setError('')}}/></label>
   <button type="button" className="akBtn akBtnPrimary" data-pmkp-validate-all disabled={busy||!Number.isInteger(year)||year<2000||year>2100} onClick={()=>void run()}>{busy?'Memproses…':'Validasi semua data layak'}</button>
   {busy&&<button type="button" onClick={()=>{stop.current=true;setMessage('Menghentikan setelah batch aktif selesai…')}}>Hentikan</button>}
  </div>
  {summary&&<div className="adList" aria-label="Ringkasan validasi">
   <span>Total record: <b>{fmt(summary.validation.total)}</b></span>
   <span>Tervalidasi: <b>{fmt(summary.validation.validated)}</b></span>
   <span>Layak: <b>{fmt(summary.validation.eligible)}</b></span>
   <span>Ditahan: <b>{fmt(summary.validation.total-summary.validation.validated-summary.validation.eligible)}</b></span>
   <span>Respons cocok unik: <b>{fmt(summary.exact.eligible_responses)}</b></span>
  </div>}
  {message&&<p role="status" aria-live="polite">{message}</p>}{error&&<p role="alert">{error}</p>}
  <small>Validasi ini khusus indikator mutu, bukan persetujuan klinis atau publikasi.</small>
 </section></details>
}
