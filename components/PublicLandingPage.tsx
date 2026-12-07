'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import {readWithDeadline} from '@/lib/ui/read-deadline'
import { createExpiringRequestCache } from '@/lib/aureka/expiring-request-cache'
import { setAurekaMode, useAurekaMode } from '@/lib/ui/aureka-mode'
import { NATIONAL_INDICATORS } from '@/lib/aureka/national-indicators'

type Indicator = {
  code?: string; title?: string; actual?: number | null; target?: number | null
  unit?: string; operator?: string; period?: string; numerator?: number | null
  denominator?: number | null; status?: string; definition?: string; source?: string
  trend?: Array<{period: string; actual: number | null; target?: number | null}>
}
type Aggregate = { label?: string; category?: string; period?: string; count?: number; total?: number; closed?: number }
type Publication = {
  period: string
  published_at: string
  payload: { indicators?: Indicator[]; classifications?: Aggregate[]; monthly?: Aggregate[]; actions?: Aggregate[]; levels?: Aggregate[]; controls?: Aggregate[] }
}
type PortalFeed = { inm?: Publication | null; safety?: Publication | null; risk?: Publication | null }
type CertificateResult = {
  status: 'valid' | 'revoked' | 'not_ready' | 'not_found'
  valid?: boolean; certificate_number?: string; recipient_name?: string
  event_title?: string; event_type?: string; event_date?: string
  issue_date?: string; issued_at?: string; manifest_sha256?: string
  issuer?: string; signature_type?: string
}

const indicatorClusters = [
  { label: 'Pencegahan Infeksi', codes: ['KKT', 'KPAPD'] },
  { label: 'Ketepatan Waktu', codes: ['WTSC', 'WTRJ', 'POE', 'KWVD', 'PHKL'] },
  { label: 'Kepatuhan Klinis', codes: ['KF', 'KCP'] },
  { label: 'Keselamatan & Kepuasan', codes: ['KIP', 'KPRPJ', 'KWTK', 'IKP'] },
] as const

function PublicationSkeleton() {
  return <span className="aurekaPublicSkeleton" aria-hidden="true" />
}

const normalize = (input: string) => input.toLocaleLowerCase('id-ID').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'')
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null
const display = (value: unknown, unit = '') => {
  if (value === null || value === undefined || value === '') return 'Belum tersedia'
  return (typeof value === 'number' ? value.toLocaleString('id-ID',{maximumFractionDigits:2}) : String(value)) + (unit ? ' ' + unit : '')
}
const dateText = (value?: string) => {
  if (!value) return 'Belum tersedia'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Pontianak'})
}
const safeAggregates = (rows?: Aggregate[]) => Array.isArray(rows) ? rows.filter(row => row && typeof row==='object').slice(0,60) : []
const publishedItems = (feed:PortalFeed|null) => Array.isArray(feed?.inm?.payload?.indicators) ? feed.inm.payload.indicators : []

// Data in this RPC is an approved public snapshot, never user-specific.
// Avoid duplicate requests when visitors switch between the portal and login.
const publicFeedRequest = createExpiringRequestCache(async (): Promise<PortalFeed|null> => {
  const { data, error } = await readWithDeadline(signal=>aurekaSupabase.rpc('aureka_public_intelligence').abortSignal(signal),undefined,30_000)
  if (error) throw error
  return (data || null) as PortalFeed|null
}, 60_000)

function EmptyData({message}:{message:string}) {
  return <div className="aurekaPublicEmpty" role="status"><strong>Belum ada data terpublikasi</strong><p>{message}</p></div>
}
function DomainHeader({kicker,title,description,id}:{kicker:string;title:string;description:string;id:string}){
  return <div className="aurekaPublicSectionHead" id={id}>
    <p className="aurekaPublicEyebrow">{kicker}</p><h2>{title}</h2><p>{description}</p>
  </div>
}
function AggregatePanel({title,rows,privacy=false}:{title:string;rows?:Aggregate[];privacy?:boolean}){
  const records = safeAggregates(rows).filter(row=>!privacy || number(row.count)===0 || (number(row.count)!==null && Number(row.count)>=5))
  const max = Math.max(1,...records.map(row => Math.max(0,number(row.count)??number(row.total)??0)))
  return <div className="aurekaPublicPanel">
    <h3>{title}</h3>
    {records.length===0?<p className="aurekaPublicMuted">Belum tersedia agregat yang disetujui untuk ditampilkan.</p>:
      <div className="aurekaPublicBars">
        {records.map((row,index)=>{
          const value=Math.max(0,number(row.count)??number(row.total)??0)
          return <div className="aurekaPublicBarRow" key={(row.label||row.period||row.category||'row')+index}>
            <div><span className={!row.label&&row.period?'aurekaPublicNumber':undefined}>{row.label||row.period||row.category||'Kategori'}</span><strong>{display(value)}</strong></div>
            <div className="aurekaPublicBarTrack"><span style={{width:(100*value/max)+'%'}}/></div>
          </div>
        })}
      </div>}
  </div>
}
function CertificateVerification({code,logoSrc}:{code:string;logoSrc:string}){
  const [result,setResult]=useState<CertificateResult|null>(null)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    let active=true
    setLoading(true);setError('');setResult(null)
    readWithDeadline(signal=>aurekaSupabase.rpc('aureka_verify_education_certificate',{p_verification_code:code}).abortSignal(signal),controller.signal,30_000).then(({data,error})=>{
      if(!active)return
      if(error)setError('Layanan verifikasi tidak dapat dihubungi. Periksa koneksi lalu coba kembali.')
      else setResult((data||{status:'not_found'}) as CertificateResult)
      setLoading(false)
    },()=>{
      if(active){setLoading(false);setError('Layanan verifikasi tidak dapat dihubungi. Coba kembali.')}
    })
    return ()=>{active=false;controller.abort()}
  },[code,attempt])
  const goBack=()=>{window.location.hash=''}
  const valid=result?.status==='valid' && result?.valid===true
  return <main className="aurekaPublic aurekaPublicVerification">
    <header className="aurekaPublicHeader"><div className="aurekaPublicContainer aurekaPublicHeaderInner">
      <a href="#" className="aurekaPublicBrand" onClick={event=>{event.preventDefault();goBack()}}>
        <img src={logoSrc} alt="" width={160} height={136}/><span><strong>AUREKA</strong><small>Verifikasi sertifikat</small></span>
      </a>
      <button className="aurekaPublicSecondary" type="button" onClick={goBack}>Kembali ke portal</button>
    </div></header>
    <section className="aurekaPublicVerifyWrap" aria-live="polite" aria-busy={loading}>
      <div className="aurekaPublicVerifyCard">
        <div className="aurekaPublicVerificationSymbol" data-verification-state={loading?'loading':error?'error':valid?'valid':'unverified'} aria-hidden="true">{loading?'…':error?'!':valid?'✓':'!'}</div>
        <p className="aurekaPublicEyebrow">PENGESAHAN SERTIFIKAT · AUREKA</p>
        {loading?<><h1>Memeriksa sertifikat</h1><p>Memastikan status melalui register penerbitan resmi.</p></>:
          error?<><h1>Pemeriksaan belum tersedia</h1><p>{error}</p><button type="button" className="aurekaPublicPrimary" onClick={()=>setAttempt(v=>v+1)}>Coba lagi</button></>:
          result?.status==='revoked'?<><h1>Sertifikat telah dicabut</h1><p>Nomor <span className="aurekaPublicNumber">{result.certificate_number||'-'}</span> tidak lagi berstatus aktif dalam register Aureka.</p></>:
          result?.status==='not_ready'?<><h1>Pengesahan belum lengkap</h1><p>Manifest penerbitan sertifikat belum tersedia untuk divalidasi.</p></>:
          !valid?<><h1>Sertifikat tidak ditemukan</h1><p>Kode verifikasi tidak dikenali. Periksa bahwa QR atau nomor verifikasi berasal dari sertifikat yang diterbitkan melalui Aureka.</p></>:
          <><h1>Sertifikat terverifikasi</h1><p>Metadata penerbitan ditemukan dan sertifikat belum tercatat sebagai dicabut.</p>
            <dl className="aurekaPublicVerifyDetails">
              <div><dt>Nomor sertifikat</dt><dd className="aurekaPublicNumber">{result.certificate_number||'-'}</dd></div>
              <div><dt>Penerima</dt><dd>{result.recipient_name||'-'}</dd></div>
              <div><dt>Kegiatan</dt><dd>{result.event_title||'-'}</dd></div>
              <div><dt>Jenis kegiatan</dt><dd>{result.event_type==='student_orientation'?'Orientasi Mahasiswa':'In House Training'}</dd></div>
              <div><dt>Tanggal terbit</dt><dd className="aurekaPublicNumber">{dateText(result.issue_date)}</dd></div>
              <div><dt>Penerbit</dt><dd>{result.issuer||'-'}</dd></div>
              <div><dt>Integritas manifest</dt><dd className="aurekaPublicHash aurekaPublicNumber">{result.manifest_sha256||'-'}</dd></div>
            </dl>
          </>}
        <p className="aurekaPublicVerifyDisclaimer">Verifikasi ini memastikan status pencatatan dalam register Aureka. QR bukan tanda tangan elektronik tersertifikasi dan halaman ini tidak menggantikan verifikasi tanda tangan kriptografis pada berkas PDF.</p>
      </div>
    </section>
  </main>
}

export default function PublicLandingPage({logoSrc,onLogin,verificationCode}:{logoSrc:string;onLogin:()=>void;verificationCode?:string}){
  const mode=useAurekaMode()
  const [feed,setFeed]=useState<PortalFeed|null>(null)
  const [loading,setLoading]=useState(true)
  const [loadError,setLoadError]=useState(false)
  const [feedAttempt,setFeedAttempt]=useState(0)
  const [certificateInput,setCertificateInput]=useState('')
  const [indicatorQuery,setIndicatorQuery]=useState('')
  const [indicatorCluster,setIndicatorCluster]=useState<string|null>(null)
  const [expandedIndicator,setExpandedIndicator]=useState<string|null>(null)
  useEffect(()=>{
    let active=true
    if(verificationCode)return
    publicFeedRequest.load().then(data=>{
      if(!active)return
      setFeed(data)
      setLoadError(false)
      setLoading(false)
    },()=>{
      if(!active)return
      setLoadError(true)
      setLoading(false)
    })
    return ()=>{active=false}
  },[verificationCode,feedAttempt])
  const feedUnavailable=loading?'Memuat data publik…':loadError?'Data publik belum dapat diperiksa.':'Belum ada periode terpublikasi'
  const indicators=useMemo(()=>publishedItems(feed),[feed])
  const measured=indicators.filter(item=>number(item.actual)!==null)
  const indicatorTerms=indicatorQuery.trim().toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean)
  const clusterCodes: readonly string[] | undefined = indicatorClusters.find(cluster=>cluster.label===indicatorCluster)?.codes
  const visibleIndicators=NATIONAL_INDICATORS.filter(([code,title])=>
    (!clusterCodes || clusterCodes.includes(code)) &&
    indicatorTerms.every(term=>(code+' '+title).toLocaleLowerCase('id-ID').includes(term)),
  )
  const available=Object.values(feed||{}).filter(Boolean).length
  const updated=Object.values(feed||{}).filter(Boolean).map(x=>x?.published_at).filter((x):x is string=>Boolean(x)).sort().at(-1)
  if(verificationCode)return <CertificateVerification key={verificationCode} code={verificationCode} logoSrc={logoSrc}/>
  const submitCertificate=()=>{const code=certificateInput.trim().toUpperCase();if(code)window.location.hash='cert/'+encodeURIComponent(code)}
  return <main className="aurekaPublic" id="beranda">
    <a className="aurekaPublicSkip" href="#konten">Lewati ke konten</a>
    <header className="aurekaPublicHeader aurekaPublicLandingHeader">
      <div className="aurekaPublicContainer aurekaPublicHeaderInner">
        <a className="aurekaPublicBrand" href="#beranda"><img src={logoSrc} alt="" width={160} height={136}/><span><strong>AUREKA</strong><small>Hospital Quality Intelligence</small></span></a>
        <nav className="aurekaPublicNav" aria-label="Navigasi publik">
          <a href="#inm">Indikator Mutu</a><a href="#safety">Keselamatan Pasien</a><a href="#risk">Manajemen Risiko</a><a href="#trust">Verifikasi</a>
        </nav>
        <div className="aurekaPublicHeaderActions">
          <button type="button" className="aurekaPublicTheme" aria-label={mode==='gelap'?'Ganti tema terang':'Ganti tema gelap'} onClick={()=>setAurekaMode(mode==='gelap'?'terang':'gelap')}>{mode==='gelap'?<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>:<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>}</button>
          <button type="button" className="aurekaPublicPrimary aurekaPublicLogin" onClick={onLogin}>Masuk ke AUREKA</button>
        </div>
      </div>
    </header>

    <div id="konten">
      <section className="aurekaPublicHero">
        <div className="aurekaPublicContainer aurekaPublicHeroGrid">
          <div>
            <p className="aurekaPublicEyebrow">Portal informasi publik</p>
            <h1>Mutu dan keselamatan pasien <span>di RSUD Kota Pontianak</span></h1>
            <p className="aurekaPublicLead">Jelajahi indikator mutu nasional, upaya keselamatan pasien, manajemen risiko, serta pengesahan sertifikat melalui satu portal institusional.</p>
            <div className="aurekaPublicHeroButtons"><a className="aurekaPublicPrimary" href="#inm">Lihat capaian mutu</a><a className="aurekaPublicSecondary" href="#trust">Verifikasi sertifikat</a></div>
            <p className="aurekaPublicInstitution">UPT RSUD Sultan Syarif Mohamad Alkadrie · Kota Pontianak</p>
          </div>
          <section className="aurekaPublicHeroPanel" aria-labelledby="aureka-public-overview" aria-busy={loading}>
            <h2 className="aurekaPublicPanelTitle" id="aureka-public-overview">Status Publikasi Data</h2>
            <div className="aurekaPublicHighlights">
              <div><span>Indikator dengan capaian</span><strong>{loading?<PublicationSkeleton/>:indicators.length?String(measured.length)+' / '+String(indicators.length):'-'}</strong><small>Dari profil yang terpublikasi</small></div>
              <div><span>Domain terpublikasi</span><strong>{loading?<PublicationSkeleton/>:loadError&&!feed?'–':String(available)+' / 3'}</strong><small>INM, keselamatan, risiko</small></div>
            </div>
            <div className="aurekaPublicPreview">
              <strong>Periode publikasi</strong>
              <p className={updated?'aurekaPublicNumber':undefined}>{loading?<PublicationSkeleton/>:updated?'Pembaruan terakhir '+dateText(updated):loadError?feedUnavailable:'Belum ada dataset yang disetujui untuk tayang di ruang publik.'}</p>
              {loadError&&<div role="alert">
                <p>{feed?'Data yang ditampilkan berasal dari pembaruan terakhir. Layanan belum dapat memuat data terbaru.':'Layanan data publik belum dapat dijangkau.'}</p>
                <button type="button" className="aurekaPublicSecondary" onClick={()=>{setLoadError(false);setLoading(true);setFeedAttempt(attempt=>attempt+1)}}>Coba lagi</button>
              </div>}
            </div>
          </section>
        </div>
      </section>

      <section className="aurekaPublicSection aurekaPublicContainer" aria-labelledby="inm-title">
        <DomainHeader id="inm" kicker="01 · INDIKATOR NASIONAL MUTU" title="Indikator Nasional Mutu" description="Jelajahi 13 indikator mutu rumah sakit. Nilai hanya ditampilkan bila sudah direkonsiliasi dan disetujui untuk publikasi."/>
        <div className="aurekaPublicSectionMeta" id="inm-title"><span className={feed?.inm?'aurekaPublicNumber':undefined}>{loading?<PublicationSkeleton/>:feed?.inm?'Periode: '+feed.inm.period:feedUnavailable}</span><span className={feed?.inm?'aurekaPublicNumber':undefined}>{loading?<PublicationSkeleton/>:feed?.inm?'Terbit: '+dateText(feed.inm.published_at):'Data tidak direkayasa'}</span></div>
        <div className="aurekaPublicCatalogToolbar">
          <label htmlFor="public-inm-search">Cari indikator</label>
          <input id="public-inm-search" type="search" value={indicatorQuery} onChange={event=>{setIndicatorQuery(event.target.value);setExpandedIndicator(null)}} placeholder="Nama atau kode indikator" autoComplete="off"/>
          <div className="aurekaPublicClusterFilters" role="group" aria-label="Kelompok indikator">
            <button type="button" aria-pressed={indicatorCluster===null} onClick={()=>{setIndicatorCluster(null);setExpandedIndicator(null)}}>Semua ({NATIONAL_INDICATORS.length})</button>
            {indicatorClusters.map(({label})=><button key={label} type="button" aria-pressed={indicatorCluster===label} onClick={()=>{setIndicatorCluster(label);setExpandedIndicator(null)}}>{label}</button>)}
          </div>
          <span role="status">{visibleIndicators.length} dari {NATIONAL_INDICATORS.length} indikator</span>
        </div>
        <div className="aurekaPublicCatalog" role="region" aria-label="Katalog Indikator Nasional Mutu" tabIndex={0} aria-busy={loading}>
          <table>
            <thead><tr><th scope="col">Indikator</th><th scope="col">Periode</th><th scope="col">Capaian</th><th scope="col">Target</th><th scope="col">Rincian</th></tr></thead>
            <tbody>{visibleIndicators.map(([code,title])=>{
              const item=indicators.find(i=>normalize(i.title||'')===normalize(title)||normalize(i.code||'')===normalize(code))
              const expanded=expandedIndicator===code
              const detailId='public-inm-detail-'+code
              const actual=number(item?.actual)
              const target=number(item?.target)
              const magnitude=Math.max(item?.unit?.includes('%')?100:1,actual??0,target??0)
              return <Fragment key={code}>
                <tr>
                  <th scope="row">{title}</th>
                  <td className={item?.period||feed?.inm?.period?'aurekaPublicNumber':undefined}>{loading?<PublicationSkeleton/>:item?.period||feed?.inm?.period||(loadError?feedUnavailable:'Belum ada data resmi')}</td>
                  <td className="aurekaPublicIndicatorValue">{loading?<PublicationSkeleton/>:actual!==null?<>{display(actual,item?.unit)}<span className="aurekaPublicProgress" aria-hidden="true"><span style={{width:Math.max(0,actual/magnitude*100)+'%'}}/></span></>:loadError?'—':<span className="aurekaPublicPending">Menunggu Rekonsiliasi</span>}</td>
                  <td className="aurekaPublicTargetValue aurekaPublicNumber">{loading?<PublicationSkeleton/>:target===null?'—':display(target,item?.unit)}</td>
                  <td><button type="button" className="aurekaPublicSecondary aurekaPublicDetailButton" aria-label={(expanded?'Tutup rincian ':'Lihat rincian ')+title} aria-expanded={expanded} aria-controls={expanded?detailId:undefined} onClick={()=>setExpandedIndicator(expanded?null:code)}>{expanded?'Tutup':'Detail'}</button></td>
                </tr>
                {expanded&&<tr id={detailId} className="aurekaPublicCatalogDetail"><td colSpan={5}><div className="aurekaPublicIndicatorDetail">
                <div><span>Target</span><strong className="aurekaPublicNumber">{item?display(item.target,item.unit):'Belum tersedia'}</strong></div>
                <div><span>Status capaian</span><strong>{item?.status||'Belum dapat dinilai'}</strong></div>
                <div><span>Numerator</span><strong className="aurekaPublicNumber">{display(item?.numerator)}</strong></div>
                <div><span>Denominator</span><strong className="aurekaPublicNumber">{display(item?.denominator)}</strong></div>
                {item?.definition&&<p><b>Definisi:</b> {item.definition}</p>}
                {item?.source&&<p><b>Sumber:</b> {item.source}</p>}
                {item?.trend&&item.trend.length>0&&<div className="aurekaPublicTrend">{item.trend.slice(-12).map((p,i)=><div key={i}><span className="aurekaPublicNumber">{p.period}</span><strong>{display(p.actual,item.unit)}</strong></div>)}</div>}
                {!item&&<p>{loading?<PublicationSkeleton/>:loadError?feedUnavailable:'Belum ada nilai indikator yang terpublikasi.'}</p>}
              </div></td></tr>}
              </Fragment>
            })}{!visibleIndicators.length&&<tr><td colSpan={5}>Tidak ada indikator sesuai pencarian.</td></tr>}</tbody>
          </table>
        </div>
        <p className="aurekaPublicFootnote">Catatan metodologis: target, operator pembanding, numerator, denominator, grain pengukuran, dan versi profil wajib mengikuti standar indikator yang disahkan. Belum tersedia bukan berarti capaian nol.</p>
      </section>

      <div className="aurekaPublicSection aurekaPublicContainer aurekaPublicGovernanceGrid">
      <section className="aurekaPublicGovernanceDomain" aria-labelledby="safety-title">
        <DomainHeader id="safety" kicker="02 · KESELAMATAN PASIEN" title="Keselamatan Pasien" description="Kinerja pelaporan dan tindak lanjut ditampilkan pada tingkat agregat. Identitas pasien, pelapor, kronologi individu, dan rincian investigasi tetap rahasia."/>
        <div className="aurekaPublicSectionMeta" id="safety-title"><span className={feed?.safety?'aurekaPublicNumber':undefined}>{feed?.safety?'Periode: '+feed.safety.period:feedUnavailable}</span></div>
        {!feed?.safety?loading||loadError?<p role="status">{feedUnavailable}</p>:<EmptyData message="Informasi keselamatan akan muncul setelah memenuhi ambang privasi, validasi, dan persetujuan publikasi."/>:
          <div className="aurekaPublicTwoColumns">
            <AggregatePanel title="Komposisi klasifikasi insiden" rows={feed.safety.payload.classifications} privacy/>
            <AggregatePanel title="Tren pelaporan" rows={feed.safety.payload.monthly} privacy/>
            <AggregatePanel title="Status tindak lanjut" rows={feed.safety.payload.actions} privacy/>
          </div>}
        <aside className="aurekaPublicGovernanceNote">
          <strong>Agregat ditinjau untuk risiko identifikasi ulang</strong>
          <p>Peningkatan jumlah laporan tidak otomatis berarti penurunan keselamatan. Data perlu ditafsirkan bersama kematangan budaya pelaporan dan tindakan perbaikan.</p>
        </aside>
      </section>

      <section className="aurekaPublicGovernanceDomain" aria-labelledby="risk-title">
        <DomainHeader id="risk" kicker="03 · MANAJEMEN RISIKO" title="Manajemen Risiko" description="Gambaran institusional pengendalian risiko tanpa membuka detail kerentanan operasional, nama penanggung jawab, atau isi risk register internal."/>
        <div className="aurekaPublicSectionMeta" id="risk-title"><span className={feed?.risk?'aurekaPublicNumber':undefined}>{feed?.risk?'Periode: '+feed.risk.period:feedUnavailable}</span></div>
        {!feed?.risk?loading||loadError?<p role="status">{feedUnavailable}</p>:<EmptyData message="Profil risiko akan muncul setelah ringkasan institusional disetujui dan rincian sensitif dikeluarkan."/>:
          <div className="aurekaPublicTwoColumns">
            <AggregatePanel title="Distribusi tingkat risiko" rows={feed.risk.payload.levels}/>
            <AggregatePanel title="Efektivitas pengendalian" rows={feed.risk.payload.controls}/>
            <AggregatePanel title="Perkembangan berkala" rows={feed.risk.payload.monthly}/>
          </div>}
        <aside className="aurekaPublicGovernanceNote"><strong>Hanya kategori yang aman diungkapkan</strong></aside>
      </section>
      </div>

      <section className="aurekaPublicSection aurekaPublicTint" aria-labelledby="trust-title"><div className="aurekaPublicContainer aurekaPublicTrustCard">
        <div className="aurekaPublicTrustHeader">
        <DomainHeader id="trust" kicker="04 · PUSAT VERIFIKASI SERTIFIKAT" title="Verifikasi keaslian sertifikat" description="Penerima In House Training dan Orientasi Mahasiswa dapat memindai QR pada sertifikat atau memasukkan kode verifikasi, tanpa memiliki akun Aureka."/>
        </div>
        <div className="aurekaPublicTrustGrid">
          <div className="aurekaPublicPanel">
            <h3 id="trust-title">Periksa sertifikat</h3>
            <form onSubmit={event=>{event.preventDefault();submitCertificate()}} className="aurekaPublicVerifyForm">
              <label htmlFor="public-cert-code">Kode verifikasi sertifikat</label>
              <input id="public-cert-code" type="text" autoComplete="off" spellCheck={false} value={certificateInput} onChange={event=>setCertificateInput(event.target.value)} placeholder="CERT-..." maxLength={70} required/>
              <button className="aurekaPublicPrimary" type="submit">Periksa keaslian</button>
            </form>
            <p className="aurekaPublicMuted">Pemindaian QR akan membuka halaman verifikasi langsung. Tidak perlu login atau mengunggah dokumen.</p>
          </div>
          <div className="aurekaPublicPanel"><h3>Bagaimana Aureka mengesahkan?</h3>
            <ol className="aurekaPublicSteps">
              <li><span aria-hidden="true">01</span>Sertifikat diterbitkan dari register kegiatan resmi.</li>
              <li><span aria-hidden="true">02</span>Identitas penerbitan dan manifest dibekukan untuk audit.</li>
              <li><span aria-hidden="true">03</span>Status diperiksa saat tautan QR diakses.</li>
              <li><span aria-hidden="true">04</span>Pencabutan sertifikat terlihat melalui sumber resmi.</li>
            </ol>
            <p className="aurekaPublicMuted">Verifikasi register berbeda dengan tanda tangan elektronik tersertifikasi.</p>
          </div>
        </div>
      </div></section>

      <footer className="aurekaPublicFooter"><div className="aurekaPublicContainer">
        <div><strong>AUREKA</strong><p>UPT RSUD Sultan Syarif Mohamad Alkadrie · Kota Pontianak</p></div>
        <div><strong>Transparansi yang bertanggung jawab</strong><p>Hanya data agregat yang telah disetujui untuk publikasi. Data operasional, identitas pasien, investigasi dan dokumen sumber tetap berada di lingkungan internal.</p></div>
        <nav aria-label="Tautan portal">
          <a href="#inm">Indikator Mutu</a>
          <a href="#safety">Keselamatan Pasien</a>
          <a href="#risk">Manajemen Risiko</a>
          <a href="#trust">Verifikasi</a>
        </nav>
      </div></footer>
    </div>
    <nav className="aurekaPublicBottomNav" aria-label="Navigasi publik ponsel">
      <a href="#beranda">Beranda</a><a href="#inm">Mutu</a><a href="#safety">Keselamatan</a><a href="#risk">Risiko</a><a href="#trust">Verifikasi</a>
    </nav>
  </main>
}
