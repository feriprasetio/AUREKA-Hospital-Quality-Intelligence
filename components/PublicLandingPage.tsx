'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import {readWithDeadline} from '@/lib/ui/read-deadline'
import { createExpiringRequestCache } from '@/lib/aureka/expiring-request-cache'
import { setAurekaMode, useAurekaMode } from '@/lib/ui/aureka-mode'
import { NATIONAL_INDICATORS } from '@/lib/aureka/national-indicators'
import { NATIONAL_INDICATOR_CLUSTERS } from '@/lib/aureka/public-indicator-clusters'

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

function EmptyData() {
  return <div className="aurekaPublicEmpty" role="status"><strong>Belum ada data terpublikasi</strong></div>
}
function DomainHeader({title,id,titleId}:{title:string;id:string;titleId:string}){
  return <div className="aurekaPublicSectionHead" id={id}><h2 id={titleId}>{title}</h2></div>
}
function IndicatorTrend({item}:{item?:Indicator}){
  const points=Array.isArray(item?.trend)?item.trend.slice(-6):[]
  const target=number(item?.target)
  const measured=points.flatMap(p=>number(p.actual)===null?[]:[p.actual as number])
  if(!measured.length)return <section className="aurekaPublicTrend"><h3>Tren 6 bulan</h3><p>Riwayat capaian belum tersedia.</p></section>
  const values=[...measured,...(target===null?[]:[target])]
  const low=Math.min(0,...values),high=Math.max(low+1,item?.unit==='%'?100:0,...values)
  const x=(i:number)=>42+i*286/Math.max(1,points.length-1)
  const y=(v:number)=>112-(v-low)/(high-low)*94
  const path=points.map((p,i)=>number(p.actual)===null?'':((i===0||number(points[i-1].actual)===null?'M':'L')+x(i)+' '+y(p.actual as number))).join(' ')
  return <section className="aurekaPublicTrend"><h3>Tren 6 bulan</h3>
    <svg viewBox="0 0 350 140" role="img" aria-label="Tren capaian dan target INM">
      {[low,(low+high)/2,high].map(v=><g key={v}><line x1="42" x2="328" y1={y(v)} y2={y(v)} stroke="var(--ap-line)"/><text x="37" y={y(v)+4} textAnchor="end">{Number(v.toFixed(1))}</text></g>)}
      {target!==null&&<line x1="42" x2="328" y1={y(target)} y2={y(target)} stroke="var(--ap-muted)" strokeDasharray="5 4" data-inm-target="true"/>}
      <path d={path} fill="none" stroke="var(--ap-accent)" strokeWidth="2.5"/>
      {points.map((p,i)=>number(p.actual)===null?null:<circle key={i} cx={x(i)} cy={y(p.actual as number)} r="3.5" fill="var(--ap-accent)"><title>{p.period}: {display(p.actual,item?.unit)}</title></circle>)}
    </svg>
    {target!==null&&<p className="aurekaPublicTargetLegend"><i aria-hidden="true"/>Target INM: <strong>{display(target,item?.unit)}</strong></p>}
    <dl className="aurekaPublicTrendValues">{points.map((p,i)=><div key={i}><dt>{p.period}</dt><dd>{display(p.actual,item?.unit)}</dd></div>)}</dl>
  </section>
}
function IndicatorInspector({code,title,item,period,onClose,mobile}:{code:string;title:string;item?:Indicator;period?:string;onClose:()=>void;mobile:boolean}){
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current
    if(!mobile||!node)return
    if(!node.open)node.showModal()
    return ()=>{if(node.open)node.close()}
  },[mobile])
  const detailId='public-inm-detail-'+code
  const content=<>
    <div className="aurekaPublicInspectorHead"><h3 id={detailId+'-title'}>{title}</h3>{mobile&&<button type="button" className="aurekaPublicSecondary" onClick={onClose} aria-label="Tutup rincian">Tutup</button>}</div>
    <div className="aurekaPublicInspectorMetric"><strong className="aurekaPublicNumeric">{display(item?.actual,item?.unit)}</strong><span className="aurekaPublicNumeric">{period||'Belum ada data resmi'}</span></div>
    <div className="aurekaPublicIndicatorDetail">
      <div><span>Target</span><strong className="aurekaPublicNumeric">{item?.operator?item.operator+' ':''}{display(item?.target,item?.unit)}</strong></div>
      <div><span>Status capaian</span><strong>{item?.status||'Belum dapat dinilai'}</strong></div>
      <div><span>Numerator</span><strong className="aurekaPublicNumeric">{display(item?.numerator)}</strong></div>
      <div><span>Denominator</span><strong className="aurekaPublicNumeric">{display(item?.denominator)}</strong></div>
      <IndicatorTrend item={item}/>
      <section className="aurekaPublicMethod"><h3>Metodologi</h3>{item?.definition&&<p>{item.definition}</p>}{item?.source&&<p>Sumber: {item.source}</p>}<p>Belum tersedia bukan berarti capaian nol.</p></section>
    </div>
  </>
  return mobile?<dialog ref={dialog} id={detailId} className="aurekaPublicCatalogDetail aurekaPublicSheet" aria-labelledby={detailId+'-title'} onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===event.currentTarget)onClose()}}><div className="aurekaPublicSheetContent">{content}</div></dialog>:<aside id={detailId} className="aurekaPublicCatalogDetail aurekaPublicPanel" aria-labelledby={detailId+'-title'}>{content}</aside>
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
            <div><span className={!row.label&&row.period?'aurekaPublicNumeric':undefined}>{row.label||row.period||row.category||'Kategori'}</span><strong>{display(value)}</strong></div>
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
        <img src={logoSrc} alt="" width={160} height={136}/><span><strong>AUREKA</strong></span>
      </a>
      <button className="aurekaPublicSecondary" type="button" onClick={goBack}>Kembali ke portal</button>
    </div></header>
    <section className="aurekaPublicVerifyWrap" aria-live="polite" aria-busy={loading}>
      <div className="aurekaPublicVerifyCard">
        <div className="aurekaPublicVerificationSymbol" data-verification-state={loading?'loading':error?'error':valid?'valid':'unverified'} aria-hidden="true">{loading?'…':error?'!':valid?'✓':'!'}</div>
        {loading?<><h1>Memeriksa sertifikat</h1><p>Memastikan status melalui register penerbitan resmi.</p></>:
          error?<><h1>Pemeriksaan belum tersedia</h1><p>{error}</p><button type="button" className="aurekaPublicPrimary" onClick={()=>setAttempt(v=>v+1)}>Coba lagi</button></>:
          result?.status==='revoked'?<><h1>Sertifikat telah dicabut</h1><p>Nomor {result.certificate_number||'-'} tidak lagi berstatus aktif dalam register Aureka.</p></>:
          result?.status==='not_ready'?<><h1>Pengesahan belum lengkap</h1><p>Manifest penerbitan sertifikat belum tersedia untuk divalidasi.</p></>:
          !valid?<><h1>Sertifikat tidak ditemukan</h1><p>Kode verifikasi tidak dikenali. Periksa bahwa QR atau nomor verifikasi berasal dari sertifikat yang diterbitkan melalui Aureka.</p></>:
          <><h1>Sertifikat terverifikasi</h1><p>Metadata penerbitan ditemukan dan sertifikat belum tercatat sebagai dicabut.</p>
            <dl className="aurekaPublicVerifyDetails">
              <div><dt>Nomor sertifikat</dt><dd className="aurekaPublicNumeric">{result.certificate_number||'-'}</dd></div>
              <div><dt>Penerima</dt><dd>{result.recipient_name||'-'}</dd></div>
              <div><dt>Kegiatan</dt><dd>{result.event_title||'-'}</dd></div>
              <div><dt>Jenis kegiatan</dt><dd>{result.event_type==='student_orientation'?'Orientasi Mahasiswa':'In House Training'}</dd></div>
              <div><dt>Tanggal terbit</dt><dd className="aurekaPublicNumeric">{dateText(result.issue_date)}</dd></div>
              <div><dt>Penerbit</dt><dd>{result.issuer||'-'}</dd></div>
              <div><dt>Integritas manifest</dt><dd className="aurekaPublicHash">{result.manifest_sha256||'-'}</dd></div>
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
  const [mobile,setMobile]=useState(false)
  useEffect(()=>{const mq=window.matchMedia('(max-width: 767px)');const sync=()=>{setMobile(mq.matches);setExpandedIndicator(null)};sync();mq.addEventListener('change',sync);return()=>mq.removeEventListener('change',sync)},[])
  useEffect(()=>{
    if(verificationCode)return
    const code=new URLSearchParams(window.location.search).get('kode')?.trim().toUpperCase()
    if(!code||code.length>70)return
    setCertificateInput(code)
    requestAnimationFrame(()=>document.getElementById('trust')?.scrollIntoView({block:'start'}))
  },[verificationCode])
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
  const indicatorTerms=indicatorQuery.trim().toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean)
  const clusterCodes: readonly string[] | undefined = NATIONAL_INDICATOR_CLUSTERS.find(cluster=>cluster.label===indicatorCluster)?.codes
  const visibleIndicators=NATIONAL_INDICATORS.filter(([code,title])=>(!clusterCodes||clusterCodes.includes(code))&&indicatorTerms.every(term=>(code+' '+title).toLocaleLowerCase('id-ID').includes(term)))
  const selected=visibleIndicators.find(([code])=>code===expandedIndicator)??(!mobile?visibleIndicators[0]:undefined)
  const findIndicator=(code:string,title:string)=>indicators.find(i=>normalize(i.title||'')===normalize(title)||normalize(i.code||'')===normalize(code))
  if(verificationCode)return <CertificateVerification key={verificationCode} code={verificationCode} logoSrc={logoSrc}/>
  const submitCertificate=()=>{const code=certificateInput.trim().toUpperCase();if(code)window.location.hash='cert/'+encodeURIComponent(code)}
  return <main className="aurekaPublic" id="beranda">
    <a className="aurekaPublicSkip" href="#konten">Lewati ke konten</a>
    <header className="aurekaPublicHeader">
      <div className="aurekaPublicContainer aurekaPublicHeaderInner">
        <a className="aurekaPublicBrand" href="#beranda"><img src={logoSrc} alt="" width={160} height={136}/><span><strong>AUREKA</strong></span></a>
        <nav className="aurekaPublicNav" aria-label="Navigasi publik">
          <a href="#inm">Indikator Mutu</a><a href="#safety">Keselamatan Pasien</a><a href="#risk">Manajemen Risiko</a><a href="#trust">Verifikasi</a>
        </nav>
        <div className="aurekaPublicHeaderActions">
          <button type="button" className="aurekaPublicTheme" aria-label={mode==='gelap'?'Ganti tema terang':'Ganti tema gelap'} onClick={()=>setAurekaMode(mode==='gelap'?'terang':'gelap')}>{mode==='gelap'?<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>:<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>}</button>
          <button type="button" className="aurekaPublicPrimary" onClick={onLogin}>Masuk ke AUREKA</button>
        </div>
      </div>
    </header>

    <div id="konten">
      <section className="aurekaPublicHero">
        <div className="aurekaPublicContainer aurekaPublicHeroGrid">
          <h1>Mutu dan keselamatan pasien di RSUD Kota Pontianak</h1>
          <div className="aurekaPublicHeroButtons"><a className="aurekaPublicPrimary" href="#inm">Lihat 13 Indikator Mutu</a><a className="aurekaPublicSecondary" href="#trust">Verifikasi Sertifikat</a></div>
        </div>
      </section>
      <section className="aurekaPublicSection aurekaPublicContainer" aria-labelledby="inm-title">
        <DomainHeader id="inm" titleId="inm-title" title="Indikator Nasional Mutu"/>
        <div className="aurekaPublicSectionMeta"><span>{feed?.inm?'Periode: '+feed.inm.period:feedUnavailable}</span>{feed?.inm&&<span>Terbit: {dateText(feed.inm.published_at)}</span>}</div>
        {loadError&&<div className="aurekaPublicPreview" role="alert"><p>{feed?'Pembaruan data belum tersedia.':'Layanan data publik belum dapat dijangkau.'}</p><button type="button" className="aurekaPublicSecondary" onClick={()=>{setLoadError(false);setLoading(true);setFeedAttempt(attempt=>attempt+1)}}>Coba lagi</button></div>}
        <div className="aurekaPublicCatalogToolbar">
          <label htmlFor="public-inm-search">Cari indikator</label>
          <input id="public-inm-search" type="search" value={indicatorQuery} onChange={event=>{setIndicatorQuery(event.target.value);setExpandedIndicator(null)}} placeholder="Nama atau kode indikator" autoComplete="off"/>
        </div>
        <div className="aurekaPublicClusterFilters" role="group" aria-label="Kelompok indikator mutu">
          <button type="button" aria-pressed={indicatorCluster===null} onClick={()=>{setIndicatorCluster(null);setExpandedIndicator(null)}}>Semua</button>
          {NATIONAL_INDICATOR_CLUSTERS.map(cluster=><button key={cluster.label} type="button" aria-pressed={indicatorCluster===cluster.label} onClick={()=>{setIndicatorCluster(cluster.label);setExpandedIndicator(null)}}>{cluster.label}</button>)}
        </div>
        <p className="aurekaPublicCatalogCount" role="status">{visibleIndicators.length} dari {NATIONAL_INDICATORS.length} indikator</p>
        <div className="aurekaPublicMasterDetail">
          <div className="aurekaPublicCatalog" role="region" aria-label="Katalog Indikator Nasional Mutu">
            <ul>{visibleIndicators.map(([code,title])=>{
              const item=findIndicator(code,title)
              const expanded=selected?.[0]===code
              const detailId='public-inm-detail-'+code
              return <li key={code}><button type="button" className="aurekaPublicDetailButton" aria-label={'Lihat rincian '+title} aria-expanded={expanded} aria-controls={expanded?detailId:undefined} onClick={()=>setExpandedIndicator(code)}>
                <span className="aurekaPublicSquircle" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12h5l3-6 3 12 3-6h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
                <span className="aurekaPublicIndicatorInfo"><strong>{title}</strong><small className="aurekaPublicNumeric">{item?.period||feed?.inm?.period||'Belum tersedia'}</small></span>
                <strong className="aurekaPublicIndicatorValue aurekaPublicNumeric">{number(item?.actual)===null?'-':display(item?.actual,item?.unit)}</strong>
              </button></li>
            })}</ul>
            {!visibleIndicators.length&&<p className="aurekaPublicEmpty" role="status">Tidak ada indikator sesuai pencarian.</p>}
          </div>
          {selected&&<IndicatorInspector key={selected[0]} code={selected[0]} title={selected[1]} item={findIndicator(selected[0],selected[1])} period={findIndicator(selected[0],selected[1])?.period||feed?.inm?.period} mobile={mobile} onClose={()=>setExpandedIndicator(null)}/>}
        </div>
      </section>

      <div className="aurekaPublicContainer aurekaPublicDomainGrid"><section className="aurekaPublicSection" aria-labelledby="safety-title">
        <DomainHeader id="safety" titleId="safety-title" title="Keselamatan Pasien"/>
        <div className="aurekaPublicSectionMeta"><span>{feed?.safety?'Periode: '+feed.safety.period:feedUnavailable}</span></div>
        {!feed?.safety?loading||loadError?<p role="status">{feedUnavailable}</p>:<EmptyData/>:
          <div className="aurekaPublicTwoColumns">
            <AggregatePanel title="Komposisi klasifikasi insiden" rows={feed.safety.payload.classifications} privacy/>
            <AggregatePanel title="Tren pelaporan" rows={feed.safety.payload.monthly} privacy/>
            <AggregatePanel title="Status tindak lanjut" rows={feed.safety.payload.actions} privacy/>
          </div>}
        <p className="aurekaPublicPrivacy">Identitas pasien, pelapor, dan rincian investigasi dirahasiakan. Jumlah laporan tidak langsung menunjukkan tingkat keselamatan.</p>
      </section>

      <section className="aurekaPublicSection" aria-labelledby="risk-title">
        <DomainHeader id="risk" titleId="risk-title" title="Manajemen Risiko"/>
        <div className="aurekaPublicSectionMeta"><span>{feed?.risk?'Periode: '+feed.risk.period:feedUnavailable}</span></div>
        {!feed?.risk?loading||loadError?<p role="status">{feedUnavailable}</p>:<EmptyData/>:
          <div className="aurekaPublicTwoColumns">
            <AggregatePanel title="Distribusi tingkat risiko" rows={feed.risk.payload.levels}/>
            <AggregatePanel title="Efektivitas pengendalian" rows={feed.risk.payload.controls}/>
            <AggregatePanel title="Perkembangan berkala" rows={feed.risk.payload.monthly}/>
          </div>}
        <p className="aurekaPublicPrivacy">Rincian kerentanan operasional dan identitas penanggung jawab dirahasiakan.</p>
      </section></div>

      <section className="aurekaPublicSection" aria-labelledby="trust-title"><div className="aurekaPublicContainer">
        <DomainHeader id="trust" titleId="trust-title" title="Verifikasi Sertifikat"/>
        <div className="aurekaPublicTrustGrid">
          <div className="aurekaPublicPanel">
            <h3>Periksa sertifikat</h3>
            <form onSubmit={event=>{event.preventDefault();submitCertificate()}} className="aurekaPublicVerifyForm">
              <label htmlFor="public-cert-code">Kode verifikasi sertifikat</label>
              <input id="public-cert-code" type="text" autoComplete="off" spellCheck={false} value={certificateInput} onChange={event=>setCertificateInput(event.target.value)} placeholder="CERT-..." maxLength={70} required/>
              <button className="aurekaPublicPrimary" type="submit">Periksa keaslian</button>
            </form>
          </div>
          <div className="aurekaPublicPanel"><h3>Tahapan verifikasi</h3>
            <ol className="aurekaPublicSteps"><li>Sertifikat diterbitkan dari register kegiatan resmi.</li><li>Identitas dan integritas penerbitan dicatat.</li><li>Kode diperiksa melalui register resmi.</li><li>Pencabutan sertifikat terlihat melalui sumber resmi.</li></ol>
            <p className="aurekaPublicMuted">Verifikasi register berbeda dengan tanda tangan elektronik tersertifikasi.</p>
          </div>
        </div>
      </div></section>

      <footer className="aurekaPublicFooter"><div className="aurekaPublicContainer">
        <div><strong>AUREKA</strong><p>RSUD Sultan Syarif Mohamad Alkadrie Kota Pontianak</p></div>
      </div></footer>
    </div>
    <nav className="aurekaPublicBottomNav" aria-label="Navigasi publik ponsel">
      <a href="#beranda">Beranda</a><a href="#inm">Mutu</a><a href="#safety">Keselamatan</a><a href="#risk">Risiko</a><a href="#trust">Verifikasi</a>
    </nav>
  </main>
}
