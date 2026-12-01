'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { documentVerificationQrUrl, documentVerificationUrl } from '@/lib/aureka/document-signature-stamp'

type SignatureAsset = {
  asset_id:string
  asset_code:string
  signer_name:string
  signer_position:string
  required_role:string
  status:'pending_authorization'|'active'|'revoked'
  image_mime_type:string
  image_data_base64:string
  image_sha256:string
  authorized_at:string|null
  authorized_user_id:string|null
}
type RecoveryStatus={asset_id:string;quarantined:boolean;owner_ready:boolean;replacement_exists:boolean}
type LegalArtifact = {
  artifact_id:string
  artifact_code:string
  title:string
  artifact_type:string
  created_at:string
  sha256:string
  signatures:Array<{
    signer:string
    role:string
    signed_at:string
    verification_code:string
    signature_asset_id:string|null
    signature_type:string
  }>
}
type Props = { role:string|null; userId:string; userName:string; onManageAccounts?:()=>void }

const allowedRoles=['ADMIN','PMKP','MANAGEMENT','DIREKTUR','KABID','DEWAN_PENGAWAS']
const statusLabels:Record<SignatureAsset['status'],string>={
  pending_authorization:'Menunggu otorisasi pemilik',
  active:'Aktif dan terotorisasi',
  revoked:'Dicabut'
}
const fmt=(value:string|null|undefined)=>value?new Date(value).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'—'
const normalize=(value:string)=>value.trim().toLocaleLowerCase('id-ID')
const basePath=()=>typeof window==='undefined'?'':window.location.pathname.replace(/\/?$/,'/')

function verificationUrl(code:string){
  return typeof window==='undefined'?'':documentVerificationUrl(code,window.location.origin,basePath())
}
function qrUrl(code:string){
  return typeof window==='undefined'?'':documentVerificationQrUrl(code,window.location.origin,basePath())
}

export default function LegalAssetsWorkspace({role,userId,userName,onManageAccounts}:Props){
  const [assets,setAssets]=useState<SignatureAsset[]>([])
  const [artifacts,setArtifacts]=useState<LegalArtifact[]>([])
  const [recovery,setRecovery]=useState<RecoveryStatus[]>([])
  const [assetError,setAssetError]=useState('')
  const [artifactError,setArtifactError]=useState('')
  const [recoveryError,setRecoveryError]=useState('')
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const canRead=allowedRoles.includes(role||'')
  const isOwner=(asset:SignatureAsset)=>role===asset.required_role&&normalize(userName)===normalize(asset.signer_name)

  const load=useCallback(async()=>{
    setLoading(true);setAssetError('');setArtifactError('');setRecoveryError('')
    setAssets([]);setArtifacts([]);setRecovery([])
    try{
      const [assetResult,artifactResult,recoveryResult]=await Promise.allSettled([
        aurekaSupabase.rpc('aureka_list_legal_signature_assets'),
        aurekaSupabase.rpc('aureka_list_legal_artifacts'),
        aurekaSupabase.rpc('aureka_signature_asset_recovery_status')
      ])
      if(assetResult.status==='fulfilled'&&!assetResult.value.error)setAssets((assetResult.value.data||[]) as SignatureAsset[])
      else setAssetError('Register aset belum dapat dibaca. Muat ulang dan periksa kewenangan akun.')
      if(artifactResult.status==='fulfilled'&&!artifactResult.value.error)setArtifacts((artifactResult.value.data||[]) as LegalArtifact[])
      else setArtifactError('Indeks dokumen belum dapat dibaca; register aset tetap tersedia.')
      if(recoveryResult.status==='fulfilled'&&!recoveryResult.value.error)setRecovery((recoveryResult.value.data||[]) as RecoveryStatus[])
      else setRecoveryError('Status pemulihan belum tersedia. Muat ulang sebelum mengunggah pengganti.')
    }finally{setLoading(false)}
  },[userId,role])
  useEffect(()=>{if(canRead)void load();else setLoading(false)},[canRead,load])

  const activate=async(asset:SignatureAsset)=>{
    if(!isOwner(asset)||asset.status!=='pending_authorization'||busy)return
    setBusy(asset.asset_code);setError('');setNotice('')
    try{
      const {data,error}=await aurekaSupabase.rpc('aureka_activate_legal_signature_asset',{p_asset_code:asset.asset_code})
      if(error)throw error
      if(!data?.success)throw new Error('Aktivasi belum dikonfirmasi oleh server.')
      setNotice('Aset tanda tangan berhasil diotorisasi oleh akun pemilik yang terverifikasi.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Otorisasi aset tanda tangan gagal.')}
    finally{setBusy('')}
  }

  const replaceQuarantined=async(asset:SignatureAsset,file:File)=>{
    const status=recovery.find(r=>r.asset_id===asset.asset_id)
    if(!(role==='ADMIN'||isOwner(asset))||asset.status!=='revoked'||!status?.quarantined||status.replacement_exists||busy)return
    if(!['image/png','image/webp'].includes(file.type)||file.size>262144||file.size<16){setError('Gunakan gambar PNG atau WebP maksimal 256 KB.');return}
    setBusy(asset.asset_code);setError('');setNotice('')
    try{
      const bytes=new Uint8Array(await file.arrayBuffer())
      let binary=''
      for(const byte of bytes)binary+=String.fromCharCode(byte)
      const {data,error}=await aurekaSupabase.rpc('aureka_replace_quarantined_signature_asset',{
        p_asset_code:asset.asset_code,p_mime:file.type,p_image_base64:btoa(binary),p_file_name:file.name
      })
      if(error)throw error
      if(!data?.success)throw new Error('Aset pengganti belum terkonfirmasi.')
      setNotice('Aset pengganti disimpan secara privat. Otorisasi pemilik diperlukan sebelum digunakan.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Aset pengganti gagal disimpan. Gunakan gambar baru yang belum pernah dipublikasikan.')}
    finally{setBusy('')}
  }

  const activeCount=useMemo(()=>assets.filter(a=>a.status==='active').length,[assets])
  const signedCount=useMemo(()=>artifacts.reduce((n,a)=>n+a.signatures.filter(s=>s.signature_type==='AUREKA_APPROVAL_RECORD').length,0),[artifacts])

  if(!canRead)return <section className="legalWorkspace"><div className="legalPanel"><h2>Akses Legal dan Asset dibatasi</h2><p>Modul ini hanya tersedia bagi role pengelola dan pejabat yang berwenang.</p></div></section>

  return <section className="legalWorkspace">
    <header className="legalHero">
      <div><h1>Legal dan Asset</h1></div>
      <button className="legalRefresh" type="button" onClick={()=>void load()} disabled={loading}>Muat ulang</button>
    </header>

    <div className="legalMetrics">
      <div><span>Aset terdaftar</span><strong>{loading||assetError?'—':assets.length}</strong></div>
      <div><span>Aktif dan terotorisasi</span><strong>{loading||assetError?'—':activeCount}</strong></div>
      <div><span>Perlu pemulihan</span><strong>{loading||recoveryError?'—':recovery.filter(r=>r.quarantined&&!r.replacement_exists).length}</strong></div>
    </div>

    {error&&<div className="legalAlert legalAlertError" role="alert">{error}</div>}
    {notice&&<div className="legalAlert legalAlertSuccess" role="status">{notice}</div>}

    <div className="legalPanel">
      <div className="legalPanelHeading"><div><h2>Aset tanda tangan pejabat</h2></div><span className="legalCount">{assets.length} aset</span></div>
      {recoveryError&&<p className="legalAlert legalAlertError" role="alert">{recoveryError}</p>}
      {loading?<p className="legalMuted">Memuat register aset...</p>:assetError?<p className="legalAlert legalAlertError" role="alert">{assetError}</p>:assets.length===0?<p className="legalMuted">Belum ada aset tanda tangan yang terdaftar.</p>:<div className="legalAssetGrid">
        {assets.map(asset=>{const state=recovery.find(r=>r.asset_id===asset.asset_id);return <article className="legalAssetCard" key={asset.asset_id}>
          <div className="legalAssetTop"><div><span className="legalAssetCode">{asset.asset_code}</span><h3>{asset.signer_name}</h3><p>{asset.signer_position}</p></div><span className={'legalStatus legalStatus-'+asset.status}>{state?.quarantined?'Karantina keamanan':statusLabels[asset.status]}</span></div>
          <div className="legalSignaturePreview">{asset.status!=='revoked'&&asset.image_data_base64?<img src={'data:'+asset.image_mime_type+';base64,'+asset.image_data_base64} alt={'Aset tanda tangan '+asset.signer_name}/>:<div className="legalPreviewState"><strong>{state?.quarantined?'Sumber lama dikarantina':asset.status==='revoked'?'Aset tidak dapat digunakan':'Pratinjau privat'}</strong><p className="legalMuted">{state?.quarantined?'Gambar lama tidak ditampilkan atau digunakan kembali karena pernah terekspos.':'Pratinjau gambar dibatasi untuk pemilik aset yang berwenang.'}</p></div>}</div>
          <dl className="legalAssetMeta"><div><dt>Role persyaratan</dt><dd>{asset.required_role}</dd></div><div><dt>Hash SHA-256 aset</dt><dd>{asset.image_sha256.slice(0,18)}…</dd></div><div><dt>Waktu otorisasi</dt><dd>{fmt(asset.authorized_at)}</dd></div></dl>
          {asset.status==='pending_authorization'&&<div className="legalOwnerAction">
            {isOwner(asset)?<><p>Akun Anda cocok dengan identitas dan role pejabat pada register. Aktivasi akan dicatat dalam audit trail.</p><button type="button" onClick={()=>void activate(asset)} disabled={busy!==''}>{busy===asset.asset_code?'Memproses...':'Otorisasi sebagai pemilik'}</button></>:<p>Menunggu otorisasi oleh akun AUREKA milik pejabat yang tercantum. Akun pengguna harus aktif, menyelesaikan perubahan password awal, dan memiliki nama serta role yang cocok persis.</p>}
          </div>}
          {asset.status==='active'&&<div className="legalActiveNote">Diotorisasi pemilik.</div>}
          {state&&(state.quarantined||asset.status==='pending_authorization')&&<div className="legalRecovery"><strong>Pemulihan aset</strong><p>{state.replacement_exists?'Pengganti sudah terdaftar; gunakan versi pengganti.':state.quarantined?'Sumber baru diperlukan.':'Sumber privat tersedia, menunggu aktivasi.'}</p><p>{state.owner_ready?'Akun pemilik siap melakukan otorisasi.':'Belum ada akun pemilik aktif dengan nama dan role yang sesuai persis, atau password awal belum diselesaikan.'}</p>{role==='ADMIN'&&!state.owner_ready&&onManageAccounts&&<button type="button" onClick={onManageAccounts}>Kelola akun pejabat →</button>}</div>}
          {asset.status==='revoked'&&<div className="legalRevokedNote">{state?.quarantined?'Aset lama tidak dapat diaktifkan kembali.':'Aset dicabut.'}
            {(role==='ADMIN'||isOwner(asset))&&state?.quarantined&&!state.replacement_exists&&<div className="legalOwnerAction"><p>Unggah sumber asli baru dari pejabat dengan izin pemilik. PNG/WebP, maksimal 256 KB. Unggahan privat berstatus menunggu otorisasi; Super Admin tidak mengesahkan atas nama pemilik.</p><label>Unggah aset pengganti <input type="file" accept="image/png,image/webp" disabled={busy!==''} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void replaceQuarantined(asset,file)}}/></label></div>}
          </div>}
        </article>})}
      </div>}
    </div>

    <div className="legalPanel">
      <div className="legalPanelHeading"><div><h2>Lembar Persetujuan Pengguna</h2></div><span className="legalCount">{loading||artifactError?"—":artifacts.length} dokumen · {loading||artifactError?"—":signedCount} persetujuan</span></div>
      {loading?<p className="legalMuted">Memuat indeks dokumen...</p>:artifactError?<p className="legalAlert legalAlertError" role="alert">{artifactError}</p>:artifacts.length===0?<p className="legalMuted">Belum ada artefak dokumen terbit yang terindeks pada register ini.</p>:<div className="legalArtifactList">
        {artifacts.map(artifact=><article className="legalArtifact" key={artifact.artifact_id}>
          <div className="legalArtifactHead"><div><span>{artifact.artifact_code}</span><h3>{artifact.title}</h3><p>{artifact.artifact_type} · {fmt(artifact.created_at)}</p><small>SHA-256: {artifact.sha256}</small></div></div>
          {artifact.signatures.length>0?<div className="legalSignatureRows">{artifact.signatures.map(sig=><div className="legalSignatureRow" key={sig.verification_code}>
            <div className="legalSignerIdentity">{(()=>{const visual=assets.find(a=>a.asset_id===sig.signature_asset_id&&a.status==='active'&&!!a.image_data_base64);return visual?<img src={'data:'+visual.image_mime_type+';base64,'+visual.image_data_base64} alt={'Tanda tangan '+sig.signer}/>:null})()}<div><strong>{sig.signer}</strong><span>{sig.role} · {fmt(sig.signed_at)}</span><small>{sig.verification_code}</small></div></div>
            <div className="legalQrBox"><img src={qrUrl(sig.verification_code)} alt={'QR verifikasi '+sig.verification_code}/><a href={verificationUrl(sig.verification_code)} target="_blank" rel="noreferrer">Verifikasi</a></div>
          </div>)}</div>:<p className="legalMuted">Belum ada rekam persetujuan dan kode verifikasi aktif.</p>}
        </article>)}
      </div>}
    </div>

  </section>
}
