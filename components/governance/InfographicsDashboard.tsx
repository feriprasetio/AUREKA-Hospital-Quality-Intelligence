'use client'
import { WorkspaceIntelligenceHeading } from '@/components/workspace/WorkspaceIntelligence'
import { useEffect, useMemo, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
import { readAurekaPortfolioSummary, readAurekaQualityRoomReportingStatus, type AurekaPortfolioSummary, type MetricCount, type MetricMonth } from '@/lib/aureka/metric-contracts'
import { AUREKA_PRIMARY_NAV, type AurekaRole } from '@/lib/aureka/module-registry'
import { buildPeriodReportHtml, periodMonths, type ReportPeriod } from '@/lib/report/monthly-report'
import type { NavigateFn } from '@/lib/aureka/focus'
import { toUserFacingError } from '@/lib/ui/error-feedback'
import PresentationMode from '@/components/governance/PresentationMode'

type Room = { id: number; name: string }
type CountItem = MetricCount
type MonthItem = MetricMonth
type Props = { rooms: Room[]; role: string | null; mode?: 'full' | 'quality'; initialRoomId?: number | null; unitLocked?: boolean; onNavigate?: NavigateFn; onOpenLogbook?: () => void; onRoomChange?: (roomId: number | null) => void; onAskNara?: (context: { period: string; scope: string }) => void }
type ChartSeries = { label: string; color: string; values: Array<number | null> }
type ChartModel = { id: string; label: string; description: string; insight: string; labels: string[]; series: ChartSeries[]; kind: 'trend' | 'distribution' | 'progress' }

const MONTHS = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']
const GLOBAL_ROLES = ['ADMIN','PMKP','MANAGEMENT','DIREKTUR','DEWAN_PENGAWAS']
const DONUT_COLORS = ['#16507a','#2d6e9e','#4f86b5','#6d9fc7','#8bb8d8','#326d91','#557f9f','#7898b3','#9ab1c5','#42627f','#6b88a4','#a9bfd1','#c4d5e2']
const n = (v: unknown) => Number.isFinite(Number(v)) ? Number(v) : 0
const fmt = (v: unknown) => n(v).toLocaleString('id-ID')
const pct = (v: unknown) => n(v).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%'
const css = [
'.infographicsDashboard{display:grid;gap:14px;color:var(--arktik-ink,#21374f)}',
'.ifHero{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:8px 0;border-block-end:1px solid var(--aureka-canvas-divider);background:transparent;}',
'.ifHero h2{margin:0;color:var(--arktik-ink,#21374f);font-size:20px;font-weight:850;letter-spacing:-.03em}',
'.ifHero p{max-width:720px;margin:6px 0 0;color:var(--ak-muted,#73849a);font-size:12px;line-height:1.6}',
'.ifFilters{display:flex;align-items:end;gap:10px;flex-wrap:wrap;flex:1 1 100%;min-width:0}',
'.ifReportBtn{min-height:44px;padding:0 14px;border:1px solid var(--clinical-edge);border-radius:9px;background:var(--clinical-surface);color:var(--theme-text-primary);font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
'.ifReportBtn:disabled{color:var(--theme-text-muted);cursor:not-allowed}',
'.ifFilters label{display:grid;gap:5px;color:var(--ak-muted,#73849a);font-size:12px;font-weight:750}',
'.ifFilters select,.ifChartToolbar select{min-width:132px;min-height:44px;padding:7px 30px 7px 10px;border:1px solid var(--clinical-edge);border-radius:9px;background:var(--clinical-field);color:var(--theme-text-primary);font-size:13px}',
'.ifScope{padding:9px 11px;border:1px solid var(--arktik-edge,#dbe4ed);border-radius:9px;background:var(--arktik-glass,#f6f9fc);color:var(--ak-muted,#73849a);font-size:12px;font-weight:750}',
'.ifKpiGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
'.ifKpi{min-width:0;padding:13px 14px;border:0;border-block-start:2.5px solid var(--clinical-edge);border-radius:0;background:transparent;box-shadow:none}',
'.ifKpi span,.ifKpi small{display:block;color:var(--ak-muted,#73849a);font-size:12px;line-height:1.45}',
'.ifKpi strong{display:block;margin:6px 0 3px;color:var(--arktik-ink,#21374f);font-size:25px;font-weight:850;line-height:1.1;font-variant-numeric:tabular-nums}',
'.ifKpi small{font-size:12px}',
'.ifKpiHead{display:flex;align-items:flex-start;justify-content:space-between;gap:6px;flex-wrap:wrap;min-width:0}.ifKpi .ifKpiBadge{display:inline-block;max-width:100%;padding:3px 7px;border-radius:999px;color:var(--clinical-badge-ink);background:var(--clinical-badge-bg);font-size:11px;font-weight:700;overflow-wrap:anywhere}.ifKpi[data-kpi-tone=attention] .ifKpiBadge{color:var(--theme-status-warn);background:var(--clinical-track)}.ifKpi[data-kpi-tone=neutral] .ifKpiBadge{color:var(--theme-text-muted);background:var(--clinical-track)}',
'.ifSectionHead{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}',
'.ifSectionHead h3{margin:0;color:var(--arktik-ink,#21374f);font-size:14px;font-weight:850}',
'.ifSectionHead p{margin:4px 0 0;color:var(--ak-muted,#73849a);font-size:12px;line-height:1.5}',
'.ifChartCard{min-width:0;padding:16px;border:0;border-block-end:1px solid var(--aureka-canvas-divider);border-radius:0;background:transparent;box-shadow:none}',
'.ifChartToolbar{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:0 0 13px}',
'.ifChartToolbar label{display:grid;gap:5px;color:var(--ak-muted,#73849a);font-size:12px;font-weight:750}',
'.ifChartToolbar .ifChartChoice{flex:1;min-width:220px}',
'.ifChartToolbar .ifChartChoice select{width:100%}',
'.ifTypeSwitch{display:flex;gap:4px;padding:3px;border:1px solid var(--clinical-edge);border-radius:10px;background:var(--clinical-track)}',
'.ifTypeSwitch button{min-height:29px;padding:5px 9px;border:0;border-radius:7px;background:transparent;color:var(--ak-muted,#73849a);font-size:12px;font-weight:800;cursor:pointer}',
'.ifTypeSwitch button[aria-pressed=true]{background:var(--clinical-surface);color:var(--theme-text-primary);box-shadow:0 1px 2px rgba(20,50,35,.08)}',
'.ifChartSvg{display:block;width:100%;height:auto;min-height:190px;overflow:visible}',
'.ifChartLegend{display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;color:var(--ak-muted,#73849a);font-size:12px}',
'.ifChartLegend span{display:inline-flex;align-items:center;gap:5px}',
'.ifChartLegend i{display:inline-block;width:9px;height:9px;border-radius:3px}',
'.ifInsight{margin-top:12px;padding:10px 12px;border-left:3px solid #16507A;border-radius:0 9px 9px 0;background:rgba(22,80,122,.07);color:var(--ak-muted,#65786f);font-size:12px;line-height:1.55}',
'.ifInsight b{color:var(--arktik-ink,#21374f)}',
'.ifLowerGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
'.ifMiniCard{min-width:0;padding:14px;border:0;border-block-end:1px solid var(--aureka-canvas-divider);border-radius:0;background:transparent}',
'.ifMiniCard h3{margin:0;color:var(--arktik-ink,#21374f);font-size:12px;font-weight:850}',
'.ifMiniCard p{margin:4px 0 10px;color:var(--ak-muted,#73849a);font-size:12px;line-height:1.5}',
'.ifMiniRow{display:grid;grid-template-columns:minmax(90px,1fr) minmax(70px,1.6fr) auto;gap:8px;align-items:center;margin:8px 0;font-size:12px}',
'.ifMiniRow>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ak-muted,#73849a)}',
'.ifMiniTrack{height:8px;overflow:hidden;border-radius:99px;background:rgba(112,139,166,.12)}.ifMiniTrack i{display:block;height:100%;border-radius:99px;background:#16507A}',
'.ifMiniRow b{color:var(--arktik-ink,#21374f);font-variant-numeric:tabular-nums}',
'.ifLinks{display:flex;gap:8px;flex-wrap:wrap}',
'.ifLink{border:1px solid var(--arktik-edge,#dbe4ed);border-radius:9px;padding:8px 11px;background:#fff;color:var(--arktik-ink,#21374f);font-size:12px;font-weight:750;cursor:pointer}',
'.ifLink:hover{border-color:#6d9ab8;background:#f4f8fb}',
'.ifNote,.ifEmpty{margin:0;color:var(--ak-muted,#73849a);font-size:12px;line-height:1.55}',
'.ifLoading,.ifError{padding:12px 14px;border-radius:10px;font-size:12px}.ifLoading{background:rgba(112,139,166,.08);color:var(--ak-muted,#73849a)}.ifError{background:transparent;color:var(--theme-status-warn);border-inline-start:2px solid var(--clinical-attention);border-radius:0}',
'@media(max-width:980px){.ifKpiGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
'@media(max-width:620px){.ifHero{display:grid;padding:8px 0}.ifHero h2{font-size:17px}.ifKpiGrid{grid-template-columns:1fr 1fr}.ifLowerGrid{grid-template-columns:1fr}.ifFilters{width:100%}.ifFilters label{flex:1}.ifFilters select{width:100%;min-width:0}.ifChartToolbar{display:grid}.ifChartToolbar .ifChartChoice{min-width:0}.ifTypeSwitch{width:100%;justify-content:space-between}.ifTypeSwitch button{flex:1}.ifChartSvg{min-height:160px}}',
'@media(max-width:380px){.ifKpiGrid,.ifLowerGrid{grid-template-columns:1fr}}'
].join('')

/** Batas atas sumbu Y yang habis dibagi 4 dengan langkah angka bulat (1; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10ⁿ). */
export function niceAxisMax(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1
  if (raw >= 1 && raw <= 12) return Math.max(4, Math.ceil(raw / 4) * 4) // jumlah kecil: langkah bilangan bulat
  const rough = raw / 4, exp = Math.pow(10, Math.floor(Math.log10(rough)))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * exp).find((v) => v >= rough) ?? 10 * exp
  return step * 4
}

function Kpi({ label, value, note, tone='neutral', badge }: { label: string; value: unknown; note?: string; tone?: 'active'|'volume'|'attention'|'neutral'; badge?: string }) {
  const known=value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))
  const resolvedTone=!known||Number(value)===0?'neutral':tone
  return <article className="ifKpi" data-kpi-tone={resolvedTone}><div className="ifKpiHead"><span>{label}</span>{known&&badge&&<span className="ifKpiBadge">{badge}</span>}</div><strong>{known?fmt(value):'Belum tersedia'}</strong>{note && <small>{note}</small>}</article>
}
function Distribution({ items }: { items: CountItem[] }) {
  const max = Math.max(1, ...items.map((item) => n(item.count)))
  if (!items.length) return <p className="ifEmpty">Belum ada observasi pada periode ini.</p>
  return <div>{items.slice(0, 7).map((item) => <div className="ifMiniRow" key={item.label}>
    <span title={item.label}>{item.label}</span><div className="ifMiniTrack"><i style={{ width: String(Math.max(0, n(item.count) / max * 100)) + '%' }} /></div><b>{fmt(item.count)}</b>
  </div>)}</div>
}
function ChartGraphic({ model, type }: { model: ChartModel; type: 'column' | 'bar' | 'line' | 'donut' }) {
  const width = 760
  const height = type === 'donut' ? 300 : 270
  const left = type === 'bar' ? 150 : 42
  const right = 20
  const top = 18
  const bottom = 42
  const plotW = width - left - right
  const plotH = height - top - bottom
  const allValues = model.series.flatMap((series) => series.values.filter((value): value is number => value !== null && Number.isFinite(value)))
  // Sumbu dibulatkan ke angka "rapi" (mis. 1.200 → 300/600/900) agar label tidak 798,75 / 532,5.
  const maxValue = type === 'line' || type === 'column' ? niceAxisMax(Math.max(1, ...allValues)) : Math.max(1, ...allValues)
  const colors = model.series.map((series) => series.color)
  if (!model.labels.length || !allValues.length) return <p className="ifEmpty">Belum ada observasi untuk grafik ini.</p>
  if (type === 'donut') {
    const values = model.labels.map((_, index) => model.series.reduce((sum, series) => sum + Math.max(0, series.values[index] ?? 0), 0))
    const total = values.reduce((sum, value) => sum + value, 0)
    if (!total) return <p className="ifEmpty">Belum ada nilai positif untuk distribusi.</p>
    const circumference = 2 * Math.PI * 78
    let offset = 0
    return <svg className="ifChartSvg" viewBox="0 0 760 300" role="img" aria-label={model.label + ', diagram donat'}>
      <circle cx="380" cy="145" r="78" fill="none" stroke="#edf1f4" strokeWidth="28"/>
      {values.map((value, index) => {
        const length = value / total * circumference
        const circle = <circle key={model.labels[index]} cx="380" cy="145" r="78" fill="none" stroke={DONUT_COLORS[index % DONUT_COLORS.length]} strokeWidth="28" strokeDasharray={String(length) + ' ' + String(circumference - length)} strokeDashoffset={String(-offset)} transform="rotate(-90 380 145)"/>
        offset += length
        return circle
      })}
      <text x="380" y="140" textAnchor="middle" fontSize="27" fontWeight="850" fill="#21374f">{fmt(total)}</text>
      <text x="380" y="161" textAnchor="middle" fontSize="11" fill="#73849a">Total</text>
      <text x="380" y="270" textAnchor="middle" fontSize="10" fill="#73849a">Rincian kategori tersedia pada legenda di bawah grafik</text>

    </svg>
  }
  if (type === 'bar') {
    const rowH = Math.min(44, Math.max(26, plotH / model.labels.length))
    const dynamicHeight = Math.max(height, top + model.labels.length * rowH + bottom)
    const seriesH = (rowH - 8) / Math.max(1, model.series.length)
    return <svg className="ifChartSvg" viewBox={'0 0 ' + width + ' ' + dynamicHeight} role="img" aria-label={model.label + ', diagram batang horizontal'}>
      {model.labels.map((label, index) => {
        const y = top + index * rowH
        return <g key={label}><text x={left - 10} y={y + rowH * .58} textAnchor="end" fontSize="10" fill="#65778a">{label.length > 23 ? label.slice(0, 21) + '…' : label}</text>
          {model.series.map((series, seriesIndex) => {
            const value = series.values[index]
            const w = value === null ? 0 : Math.max(0, value / maxValue * (plotW - 8))
            const barY = y + 4 + seriesIndex * seriesH
            return <g key={series.label}><rect x={left} y={barY} width={plotW} height={Math.max(5, seriesH - 3)} rx="3" fill="#eef2f5"/>{value !== null && <rect x={left} y={barY} width={w} height={Math.max(5, seriesH - 3)} rx="3" fill={series.color}/>}<text x={left + w + 6} y={barY + Math.max(5, seriesH - 3) * .8} fontSize="11" fontWeight="700" fill="#21374f">{value === null ? '-' : fmt(value)}</text></g>
          })}
        </g>
      })}
    </svg>
  }
  if (type === 'line') {
    const xAt = (index: number) => left + (model.labels.length <= 1 ? plotW / 2 : index / (model.labels.length - 1) * plotW)
    const yAt = (value: number) => top + plotH - value / maxValue * plotH
    return <svg className="ifChartSvg" viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={model.label + ', diagram garis'}>
      {[0, .25, .5, .75, 1].map((fraction) => <g key={fraction}><line x1={left} x2={width - right} y1={top + plotH * fraction} y2={top + plotH * fraction} stroke="#e9eef2" strokeDasharray="3 4"/><text x={left - 8} y={top + plotH * fraction + 3} textAnchor="end" fontSize="11" fill="#5b6b7f">{fmt(maxValue * (1 - fraction))}</text></g>)}
      {model.series.map((series) => {
        const points = series.values.map((value, index) => value === null ? null : [xAt(index), yAt(value)] as const)
        const segments: string[] = []
        let current = ''
        points.forEach((point) => { if (!point) { if (current) segments.push(current); current = '' } else current += (current ? ' L ' : 'M ') + point[0] + ' ' + point[1] })
        if (current) segments.push(current)
        return <g key={series.label}><path d={segments.join(' ')} fill="none" stroke={series.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{points.map((point, index) => point ? <circle key={index} cx={point[0]} cy={point[1]} r="3.5" fill="#fff" stroke={series.color} strokeWidth="2"><title>{model.labels[index]} · {series.label}: {fmt(series.values[index])}</title></circle> : null)}</g>
      })}
      {model.labels.map((label, index) => <text key={label} x={xAt(index)} y={height - 14} textAnchor="middle" fontSize="11" fill="#5b6b7f">{label}</text>)}
    </svg>
  }
  const groupW = plotW / model.labels.length
  const groupGap = Math.min(8, groupW * .16)
  const barW = Math.max(4, (groupW - groupGap * 2) / Math.max(1, model.series.length))
  return <svg className="ifChartSvg" viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={model.label + ', diagram kolom'}>
    {[0, .25, .5, .75, 1].map((fraction) => <g key={fraction}><line x1={left} x2={width - right} y1={top + plotH * fraction} y2={top + plotH * fraction} stroke="#e9eef2" strokeDasharray="3 4"/><text x={left - 8} y={top + plotH * fraction + 3} textAnchor="end" fontSize="11" fill="#5b6b7f">{fmt(maxValue * (1 - fraction))}</text></g>)}
    {model.labels.map((label, index) => <g key={label}>{model.series.map((series, seriesIndex) => {
      const value = series.values[index]
      const h = value === null ? 0 : value / maxValue * plotH
      const x = left + index * groupW + groupGap + seriesIndex * barW
      return <g key={series.label}><rect x={x} y={top + plotH - h} width={barW - 3} height={h} rx="3" fill={series.color}><title>{label} · {series.label}: {value === null ? 'Belum ada observasi' : fmt(value)}</title></rect></g>
    })}<text x={left + index * groupW + groupW / 2} y={height - 14} textAnchor="middle" fontSize="11" fill="#5b6b7f">{label.length > 9 ? label.slice(0, 8) : label}</text></g>)}
  </svg>
}
function ChartLegend({ series }: { series: ChartSeries[] }) {
  return <div className="ifChartLegend">{series.map((item) => <span key={item.label}><i style={{ background: item.color }}/>{item.label}</span>)}</div>
}

export default function InfographicsDashboard({ rooms, role, mode = 'full', initialRoomId = null, unitLocked = false, onNavigate, onOpenLogbook, onRoomChange, onAskNara }: Props) {
  // Di HP, Analitik di Beranda dilipat agar Beranda tidak menumpuk; dibuka lewat tombol.
  const [mobileOpen, setMobileOpen] = useState(false)
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [roomValue, setRoomValue] = useState(initialRoomId == null ? '' : String(initialRoomId))
  const [loaded, setLoaded] = useState<{ key: string; summary: AurekaPortfolioSummary; retrievedAt: string } | null>(null)
  const [finishedKey, setFinishedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [chartId, setChartId] = useState('quality-trend')
  const [chartType, setChartType] = useState<'column' | 'bar' | 'line' | 'donut'>('line')
  const canChooseRoom = GLOBAL_ROLES.includes(role || '') && !unitLocked
  const roomId = roomValue ? Number(roomValue) : null
  const requestKey = JSON.stringify([year, roomId, role, unitLocked])
  const current = loaded?.key === requestKey ? loaded : null
  const summary = current?.summary ?? null
  const summaryRetrievedAt = current?.retrievedAt ?? null
  const loading = finishedKey !== requestKey
  const selectedRoomName = summary?.room_name ?? (roomId == null ? (canChooseRoom ? 'Seluruh rumah sakit' : 'Unit penugasan') : rooms.find((room) => Number(room.id) === roomId)?.name || 'Unit terpilih')
  const qualityOnly = mode === 'quality'
  // Nilai: m1..m12 (bulan), q1..q4 (triwulan), y (tahun).
  const [reportPeriod, setReportPeriod] = useState(() => 'm' + (new Date().getMonth() + 1))
  const parsedPeriod: ReportPeriod = reportPeriod === 'y' ? { kind: 'year' } : reportPeriod.startsWith('q') ? { kind: 'quarter', quarter: Number(reportPeriod.slice(1)) } : { kind: 'month', month: Number(reportPeriod.slice(1)) }
  const [reportBusy, setReportBusy] = useState(false)
  const [presentationKey, setPresentationKey] = useState<string | null>(null)
  const [presentReported, setPresentReported] = useState<{ key: string; done: number; total: number; missing: string[] } | null>(null)
  const openPresentation = () => {
    if (!summary || loading) return
    setPresentReported(null)
    setPresentationKey(requestKey)
    if (summary.year !== new Date().getFullYear()) return
    const month = new Date().getMonth() + 1
    const scopeRooms = summary.room_id == null ? rooms : rooms.filter((r) => Number(r.id) === summary.room_id)
    void readAurekaQualityRoomReportingStatus(aurekaSupabase, Number(year)).then((result) => {
      if (result.status !== 'complete' || !result.data) return
      const done = new Set(result.data.filter((r) => r.month === month).map((r) => r.room_id))
      setPresentReported({ key: requestKey, done: scopeRooms.filter((r) => done.has(Number(r.id))).length, total: scopeRooms.length, missing: scopeRooms.filter((r) => !done.has(Number(r.id))).map((r) => r.name) })
    })
  }
  // Laporan bulanan PMKP: jendela baru dibuka langsung saat klik (agar tidak diblokir), lalu diisi.
  const openReport = async () => {
    if (!summary || loading || reportBusy) return
    const win = window.open('', '_blank')
    if (!win) { setError('Jendela laporan diblokir browser. Izinkan pop-up untuk AUREKA lalu coba lagi.'); return }
    win.document.write('<p style="font-family:sans-serif;padding:24px">Menyiapkan laporan…</p>')
    setReportBusy(true)
    try {
      const rep = await readAurekaQualityRoomReportingStatus(aurekaSupabase, summary.year)
      if (rep.status !== 'complete' || !rep.data) throw new Error(rep.error || 'Status pelaporan belum tersedia.')
      const scopeRooms = summary.room_id == null ? rooms : rooms.filter((r) => Number(r.id) === summary.room_id)
      const ms = periodMonths(parsedPeriod)
      const byRoom = new Map<number, number[]>()
      for (const r of rep.data) { const m = Number(r.month); if (!ms.includes(m)) continue; const id = Number(r.room_id); byRoom.set(id, [...(byRoom.get(id) || []), m]) }
      const { data: auth } = await aurekaSupabase.auth.getUser()
      const html = buildPeriodReportHtml({ year: summary.year, period: parsedPeriod, scope: summary.room_name, summary: summary as any, rooms: scopeRooms.map((r) => ({ name: r.name, months: byRoom.get(Number(r.id)) || [] })), preparedBy: String(auth.user?.user_metadata?.full_name || auth.user?.email || 'pengguna AUREKA') })
      win.document.open(); win.document.write(html); win.document.close()
    } catch {
      win.close(); setError('Laporan belum dapat disusun. Coba lagi.')
    } finally { setReportBusy(false) }
  }

  useEffect(() => {
    setRoomValue(initialRoomId == null ? '' : String(initialRoomId))
  }, [initialRoomId])
  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    setFinishedKey(null); setLoaded(null); setPresentationKey(null); setError('')
    void readAurekaPortfolioSummary(aurekaSupabase, Number(year), roomId, controller.signal).then((result) => {
      if (cancelled) return
      if (result.status !== 'complete' || !result.data) {
        setLoaded(null)
        setError('Ringkasan belum dapat dimuat. Coba lagi atau hubungi administrator.')
      } else {
        setLoaded({ key: requestKey, summary: result.data, retrievedAt: result.retrievedAt })
      }
      setFinishedKey(requestKey)
    }).catch((cause: unknown) => {
      if (!cancelled) { setLoaded(null); setError(toUserFacingError(cause, { fallback: 'Ringkasan belum dapat dimuat.' })); setFinishedKey(requestKey) }
    })
    return () => { cancelled = true; controller.abort() }
  }, [year, roomId, requestKey])

  const validationRate = useMemo(() => n(summary?.quality.validation_rate), [summary])
  const years = Array.from({ length: 5 }, (_, index) => String(new Date().getFullYear() - index))
  const chartModels = useMemo<ChartModel[]>(() => {
    if (!summary) return []
    const months = Array.from({ length: 12 }, (_, index) => index + 1)
    const monthData = (items: MonthItem[], key: 'total' | 'validated') => months.map((month) => {
      const found = items.find((item) => n(item.month) === month)
      return found ? n(found[key]) : null
    })
    const distribution = (id: string, label: string, description: string, insight: string, items: CountItem[], kind: ChartModel['kind'] = 'distribution'): ChartModel => ({
      id, label, description, insight, kind, labels: items.map((item) => item.label),
      series: [{ label: 'Jumlah', color: '#16507A', values: items.map((item) => n(item.count)) }],
    })
    const result: ChartModel[] = [
      { id: 'quality-trend', label: 'Tren pengumpulan dan validasi indikator', description: 'Perbandingan catatan indikator yang masuk dan yang telah tervalidasi per bulan.', insight: 'Catatan tervalidasi merupakan bagian dari keseluruhan catatan. Bulan dengan 0 catatan berarti belum ada record yang masuk pada bulan tersebut; angka ini bukan capaian 0%. Untuk patient_episode tersedia grafik terpisah.', kind: 'trend', labels: months.map((month) => MONTHS[month - 1]), series: [
        { label: 'Seluruh catatan', color: '#77a9c7', values: monthData(summary.quality.monthly || [], 'total') },
        { label: 'Tervalidasi', color: '#286d91', values: monthData(summary.quality.monthly || [], 'validated') },
      ] },
      { id: 'clinical-episode-trend', label: 'Tren episode pelayanan klinis', description: 'Jumlah catatan per pasien dan episode yang telah tervalidasi per bulan.', insight: 'Episode dihitung sebagai record agregat berdasarkan grain patient_episode. Tidak ada nama, nomor rekam medis, subject key, atau rincian klinis individual yang dikirim ke grafik.', kind: 'trend', labels: months.map((month) => MONTHS[month - 1]), series: [
        { label: 'Episode tercatat', color: '#83a78c', values: monthData(summary.clinical.monthly || [], 'total') },
        { label: 'Episode tervalidasi', color: '#327354', values: monthData(summary.clinical.monthly || [], 'validated') },
      ] },
      distribution('clinical-episode-categories', 'Kategori episode pelayanan klinis', 'Jumlah episode yang memiliki respons pada indikator menurut kategori indikator.', 'Satu episode dapat muncul pada lebih dari satu kategori bila episode tersebut memuat beberapa indikator lintas kategori. Karena itu jumlah kategori tidak harus sama dengan total episode.', summary.clinical.categories || []),
      distribution('quality-categories', 'Sebaran kategori indikator mutu', 'Jumlah master indikator menurut kategori yang tercatat.', 'Grafik menunjukkan komposisi master indikator, bukan tingkat pencapaian target mutu.', summary.quality.categories || []),
    ]
    if (!qualityOnly) result.push(
      { id: 'incident-trend', label: 'Tren laporan insiden keselamatan pasien', description: 'Jumlah laporan insiden per bulan berdasarkan agregasi server.', insight: 'Grafik ini menggambarkan volume pelaporan, bukan tingkat insiden per jumlah pasien atau patient-days. Kenaikan laporan tidak otomatis berarti keselamatan memburuk.', kind: 'trend', labels: months.map((month) => MONTHS[month - 1]), series: [{ label: 'Laporan insiden', color: '#c58a48', values: monthData(summary.incidents.monthly || [], 'total') }] },
      distribution('risk-levels', 'Distribusi tingkat risiko', 'Jumlah risiko pada setiap tingkat risiko sesuai klasifikasi register.', 'Gunakan distribusi ini untuk melihat konsentrasi risiko. Penilaian prioritas tetap mempertimbangkan skor, residual, kontrol, dan selera risiko.', summary.risk.levels || []),
      distribution('risk-categories', 'Distribusi kategori risiko', 'Jumlah risiko menurut kelompok kategori risiko rumah sakit.', 'Kategori dengan jumlah terbesar menunjukkan area dengan beban register tertinggi, bukan dengan sendirinya tingkat risiko tertinggi.', summary.risk.categories || []),
      { id: 'rtl-status', label: 'Status rencana tindak lanjut', description: 'Perbandingan jumlah RTL selesai, belum selesai, dan yang melewati tenggat.', insight: 'RTL melewati tenggat merupakan bagian dari RTL belum selesai; kategori tersebut ditampilkan sebagai penanda perhatian dan tidak boleh dijumlahkan kembali sebagai kelompok terpisah.', kind: 'progress', labels: ['Selesai', 'Belum selesai', 'Lewat tenggat'], series: [{ label: 'Jumlah RTL', color: '#16507A', values: [n(summary.program.completed_actions), n(summary.program.open_actions), n(summary.program.overdue_actions)] }] },
    )
    return result
  }, [summary, qualityOnly])
  const activeChart = chartModels.find((model) => model.id === chartId) || chartModels[0]
  useEffect(() => { if (chartModels.length && !chartModels.some((model) => model.id === chartId)) { setChartId(chartModels[0].id); setChartType(chartModels[0].kind === 'trend' ? 'line' : 'column') } }, [chartModels, chartId])

  const sourceLinks = [
    { id: 'quality', label: 'Indikator Mutu' },
    { id: 'safety', label: 'Keselamatan Pasien' },
    { id: 'risk', label: 'Manajemen Risiko' },
    { id: 'analytics', label: 'Program dan RTL' },
  ].filter((link) => AUREKA_PRIMARY_NAV.some((module) => module.id === link.id && module.requiredRoles.includes((role || '') as AurekaRole)))

  return <section className="infographicsDashboard" data-mobile-collapsed={!qualityOnly && !mobileOpen ? 'true' : undefined} aria-label={qualityOnly ? 'Ikhtisar indikator mutu' : 'Ikhtisar kinerja rumah sakit'}>
    <style>{css}</style>
    <header className="ifHero">
      <WorkspaceIntelligenceHeading>{qualityOnly ? 'Capaian Indikator Mutu' : 'Analitik & Infografis Rumah Sakit'}</WorkspaceIntelligenceHeading>
      {!qualityOnly && <button type="button" className="ifMobileToggle" aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)}>{mobileOpen ? 'Sembunyikan analitik' : 'Lihat analitik & grafik'}</button>}
      <div className="ifFilters">
        <label>Periode<select value={year} onChange={(event) => setYear(event.target.value)}>{years.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        {canChooseRoom && <label>Unit<select value={roomValue} onChange={(event) => { const next = event.target.value; setRoomValue(next); onRoomChange?.(next ? Number(next) : null) }}><option value="">Seluruh rumah sakit</option>{rooms.map((room) => <option key={room.id} value={String(room.id)}>{room.name}</option>)}</select></label>}
        {!canChooseRoom && <span className="ifScope">{selectedRoomName}</span>}
        {!qualityOnly && <label>Periode laporan<select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value)}>
          <optgroup label="Bulanan">{MONTHS.map((m, i) => <option key={m} value={'m' + (i + 1)}>{m}</option>)}</optgroup>
          <optgroup label="Triwulan">{['I', 'II', 'III', 'IV'].map((q, i) => <option key={q} value={'q' + (i + 1)}>Triwulan {q}</option>)}</optgroup>
          <optgroup label="Tahunan"><option value="y">Satu tahun penuh</option></optgroup>
        </select></label>}
        {!qualityOnly && <button type="button" className="ifReportBtn" disabled={!summary || reportBusy} onClick={() => void openReport()}>{reportBusy ? 'Menyusun…' : 'Laporan PDF'}</button>}
        {!qualityOnly && <button type="button" className="ifReportBtn ifPresentBtn" disabled={!summary} onClick={openPresentation} title="Tampilkan ringkasan sebagai slide layar penuh untuk rapat">Presentasi</button>}
        {onOpenLogbook && <button type="button" className="ifReportBtn" onClick={onOpenLogbook}>Lihat Logbook</button>}
        {onAskNara && <button type="button" className="ifReportBtn" disabled={!summary} onClick={() => summary && onAskNara({ period: String(summary.year), scope: summary.room_name })}>Analisis dengan NARA</button>}
        {!qualityOnly && summary && <PresentationMode open={presentationKey === requestKey} onClose={() => setPresentationKey(null)} summary={summary as any} year={summary.year} scope={summary.room_name} reported={presentReported?.key === requestKey ? presentReported : null} />}
      </div>
    </header>
    {error && <div className="ifError" role="alert">{error}</div>}
    {loading && <div className="ifLoading" role="status">Memuat ringkasan…</div>}
    {!loading && summary && <>
      <div className="ifKpiGrid">
        <Kpi label="Indikator aktif" value={summary.quality.active_indicators} tone="active" badge={summary.quality.active_indicators>0?'Aktif':'Nihil'} note="Master indikator pada periode terpilih"/>
        <Kpi label="Catatan indikator" value={summary.quality.records} tone="volume" note="Di luar catatan per pasien"/>
        <Kpi label="Catatan tervalidasi" value={summary.quality.validated} tone="active" badge={summary.quality.records>0?pct(validationRate)+' tervalidasi':undefined} note={'Tingkat validasi ' + pct(validationRate)}/>
        <Kpi label="Episode klinis" value={summary.clinical.episodes} tone="volume" badge={summary.clinical.validation_rate==null?undefined:pct(summary.clinical.validation_rate)+' tervalidasi'} note={pct(summary.clinical.validation_rate) + ' tervalidasi'}/>
        <Kpi label="Audit Clinical Pathway" value={summary.clinical.clinical_pathway_audits} note={fmt(summary.clinical.clinical_pathway_validated) + ' tervalidasi'}/>
        <Kpi label="Audit Kematian Klinis" value={summary.clinical.clinical_death_audits} note={fmt(summary.clinical.clinical_death_validated) + ' tervalidasi'}/>
        {!qualityOnly && <Kpi label="Laporan insiden" value={summary.incidents.total} tone={summary.incidents.open>0?'attention':'neutral'} badge={summary.incidents.open==null?undefined:summary.incidents.open>0?fmt(summary.incidents.open)+' masih terbuka':'Nihil'} note={fmt(summary.incidents.open) + ' masih terbuka'}/>}
        {!qualityOnly && <Kpi label="Risiko sangat tinggi" value={summary.risk.very_high} tone="attention" note={fmt(summary.risk.open) + ' berstatus Open'}/>}
        {!qualityOnly && <Kpi label="RTL belum selesai" value={summary.program.open_actions} tone="attention" note={fmt(summary.program.overdue_actions) + ' melewati tenggat'}/>}
      </div>
      {activeChart && <section className="ifChartCard" aria-label="Eksplorasi grafik ikhtisar">
        <div className="ifSectionHead"><h3>Eksplorasi Ikhtisar</h3></div>
        <div className="ifChartToolbar">
          <label className="ifChartChoice">Pilih grafik<select value={activeChart.id} onChange={(event) => { const next = chartModels.find((model) => model.id === event.target.value); setChartId(event.target.value); setChartType(next?.kind === 'trend' ? 'line' : 'column') }}>{chartModels.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}</select></label>
          <div><span style={{display:'block',marginBottom:5,color:'var(--ak-muted,#73849a)',fontSize: 12,fontWeight:750}}>Bentuk grafik</span><div className="ifTypeSwitch" role="group" aria-label="Pilih bentuk grafik">
            {(activeChart.kind === 'trend' ? ([['column','Kolom'],['bar','Batang'],['line','Garis']] as const) : ([['column','Kolom'],['bar','Batang'],['donut','Donat']] as const)).map(([type,label]) => <button type="button" key={type} aria-pressed={chartType===type} onClick={() => setChartType(type)}>{label}</button>)}
          </div></div>
        </div>
        <div className="ifSectionHead"><div><h3>{activeChart.label}</h3><p>{activeChart.description}</p></div></div>
        <ChartGraphic model={activeChart} type={chartType}/>
        {chartType === 'donut' && <div className="ifMiniCard" style={{marginTop:8}}><Distribution items={activeChart.labels.map((label,index)=>({label,count:activeChart.series.reduce((sum,series)=>sum+Math.max(0,series.values[index]??0),0)}))}/></div>}
        {chartType !== 'donut' && <ChartLegend series={activeChart.series}/>}
        <div className="ifInsight"><b>Catatan interpretasi:</b> {activeChart.insight}</div>
      </section>}
      <div className="ifLowerGrid">
        <section className="ifMiniCard"><h3>Episode klinis menurut kategori indikator</h3><p>Jumlah episode pasien per kategori. Satu episode dapat dihitung pada lebih dari satu kategori.</p><Distribution items={summary.clinical.categories || []}/></section>
        <section className="ifMiniCard"><h3>Distribusi indikator menurut kategori</h3><p>Jumlah master indikator per kategori; bukan nilai capaian indikator.</p><Distribution items={summary.quality.categories || []}/></section>
        {!qualityOnly && <section className="ifMiniCard"><h3>Profil tingkat risiko</h3><p>Jumlah risiko pada tiap level yang tercatat.</p><Distribution items={summary.risk.levels || []}/></section>}
        {!qualityOnly && <section className="ifMiniCard"><h3>Komposisi kategori risiko</h3><p>Kategori dengan jumlah register terbesar.</p><Distribution items={summary.risk.categories || []}/></section>}
        {!qualityOnly && <section className="ifMiniCard ifMiniWide"><h3>Ringkasan program dan RTL</h3><p>Angka ringkasan tata kelola tahun {summary.year}.</p>
          <div className="ifProgramStats">
            <Kpi label="Rekomendasi" value={summary.program.recommendations}/>
            <Kpi label="Total RTL" value={summary.program.actions}/>
            <Kpi label="RTL selesai" value={summary.program.completed_actions} tone="active" badge={summary.program.completed_actions>0?'Selesai':'Nihil'}/>
          </div>
        </section>}
      </div>
    </>}
    {!qualityOnly && onNavigate && <nav className="ifLinks" aria-label="Buka ruang kerja sumber">{sourceLinks.map((link) => <button type="button" className="ifLink" key={link.id} onClick={() => onNavigate(link.id)}>{link.label}</button>)}</nav>}
    {summaryRetrievedAt && <time className="ifNote" dateTime={summaryRetrievedAt}>{new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Pontianak'}).format(new Date(summaryRetrievedAt))}</time>}
  </section>
}
