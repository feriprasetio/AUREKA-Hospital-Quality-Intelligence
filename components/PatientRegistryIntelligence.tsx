'use client'
import { useEffect, useState } from 'react'
import { aurekaSupabase } from '@/lib/aureka/supabase'
type PatientIndexSummary = { total: number; kunjungan_berulang: number; dengan_nik: number; terhubung_simrs: number; terakhir_diperbarui: string | null }
type Props = { onOpenDirectory: () => void }
const number = (value: unknown) => Number(value ?? 0).toLocaleString('id-ID')
const percent = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0
export default function PatientRegistryIntelligence({ onOpenDirectory }: Props) {
  const [summary, setSummary] = useState<PatientIndexSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true); setError('')
      const result = await aurekaSupabase.rpc('aureka_patient_index_summary')
      if (cancelled) return
      if (result.error) { setSummary(null); setError('Ringkasan direktori pasien belum tersedia. Pastikan migrasi indeks pasien dan hak akses database telah diterapkan.') }
      else setSummary(result.data as PatientIndexSummary)
      setLoading(false)
    })().catch(() => { if (!cancelled) { setSummary(null); setError('Ringkasan pasien tidak dapat dimuat. Periksa koneksi dan hak akses.'); setLoading(false) } })
    return () => { cancelled = true }
  }, [])
  const total = summary ? Number(summary.total ?? 0) : 0
  const withNik = summary ? Number(summary.dengan_nik ?? 0) : 0
  const simrs = summary ? Number(summary.terhubung_simrs ?? 0) : 0
  const cards = [
    { label: 'Pasien terdaftar', value: summary ? number(total) : '—', caption: '' },
    { label: 'Memiliki NIK', value: summary ? number(withNik) : '—', caption: summary && total > 0 ? percent(withNik,total)+'% dari pasien terindeks' : '' },
    { label: 'Terhubung SIMRS', value: summary ? number(simrs) : '—', caption: summary && total > 0 ? percent(simrs,total)+'% dari pasien terindeks' : '' },
  ]
  return <section className="patientRegistryIntelligence" aria-labelledby="patient-registry-intelligence-title" aria-busy={loading}>
    <header className="priHero">
      <div><h2 id="patient-registry-intelligence-title">Direktori Pasien</h2></div>
      {loading && <span className="priStatus" role="status">Memuat data</span>}
    </header>
    {error && <div className="priNotice" role="status">{error}</div>}
    <div className="priMetrics">{cards.map(card=><article className="priMetric" key={card.label}><span>{card.label}</span><strong>{loading?'…':card.value}</strong>{card.caption && <small>{card.caption}</small>}</article>)}</div>
    <div className="priActions"><button type="button" className="priPrimary" onClick={onOpenDirectory}>Lihat Direktori</button></div>
    <style jsx>{`
      .patientRegistryIntelligence{display:grid;gap:18px;min-width:0;color:var(--ink,#18324a)}
      .priHero{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:22px;border:1px solid rgba(255,255,255,.8);border-radius:22px;background:var(--bg-surface);box-shadow:none}
      .priEyebrow{font-size:10px;letter-spacing:.14em;font-weight:800;color:#38799f}.priHero h2{margin:8px 0 7px;font-size:clamp(20px,2vw,27px);line-height:1.2;font-weight:800;color:#193c59}.priHero p{max-width:68ch;margin:0;color:#657b8d;font-size:13px;line-height:1.65}
      .priStatus{flex:none;font-size:12px;font-weight:700;color:var(--aureka-color-foreground-secondary)}
      .priMetrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.priMetric{display:grid;gap:9px;min-width:0;padding:18px;border:1px solid rgba(255,255,255,.88);border-radius:18px;background:var(--bg-surface);box-shadow:none}
      .priMetric span{font-size:12px;font-weight:700;color:var(--aureka-color-foreground-secondary)}.priMetric strong{font-size:clamp(24px,3vw,34px);font-weight:800;letter-spacing:-.04em;color:#1d5274;font-variant-numeric:tabular-nums}.priMetric small{font-size:11px;line-height:1.5;color:var(--aureka-color-foreground-secondary)}
      .priActions{display:flex;flex-wrap:wrap;gap:9px}.priActions button{min-height:42px;padding:0 15px;border-radius:12px;font:inherit;font-size:12px;font-weight:750;cursor:pointer}
      .priPrimary{border:1px solid #245f86;background:#245f86;color:#fff;box-shadow:none}.priSecondary{border:1px solid #c8d9e5;background:var(--bg-surface);color:#285674}.priNara{border:1px solid rgba(67,151,177,.38);background:color-mix(in srgb, rgb(222 244 247) 72%, var(--bg-surface));color:#246678}
      .priNotice{padding:12px 14px;border:1px solid #e5d4b1;border-radius:12px;background:var(--bg-surface);color:#7a5d2b;font-size:12px;line-height:1.5}.priFootnote{font-size:11px;line-height:1.5;color:#82919d}
      @media(max-width:760px){.priHero{display:grid}.priMetrics{grid-template-columns:1fr}.priMetric{grid-template-columns:1fr auto}.priMetric small{grid-column:1/-1}.priActions{display:grid}.priActions button{width:100%}}
      :global(html[data-mode="gelap"]) .priHero,:global(html[data-mode="gelap"]) .priMetric{background:var(--bg-surface);border-color:rgba(255,255,255,.1);box-shadow:none}
      :global(html[data-mode="gelap"]) .priHero h2,:global(html[data-mode="gelap"]) .priMetric strong{color:#d9eefb}
      :global(html[data-mode="gelap"]) .priHero p,:global(html[data-mode="gelap"]) .priMetric span,:global(html[data-mode="gelap"]) .priMetric small,:global(html[data-mode="gelap"]) .priFootnote{color:#a7b8c7}
      :global(html[data-mode="gelap"]) .priSecondary{background:var(--bg-surface);border-color:rgba(255,255,255,.12);color:#cfe7f4}
    `}</style>
  </section>
}
