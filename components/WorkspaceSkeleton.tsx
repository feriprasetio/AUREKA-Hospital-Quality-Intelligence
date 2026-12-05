'use client'

import { useEffect, useState } from 'react'

/** Kerangka berkilau saat modul dimuat: bentuknya meniru isi (judul, 4 kartu angka, panel). */
export default function WorkspaceSkeleton({ label }: { label: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    const timer = window.setTimeout(() => setSlow(true), 12000)
    return () => window.clearTimeout(timer)
  }, [label])
  return (
    <div className="wsSkeleton" role="status" aria-live="polite" aria-busy="true">
      <p>Memuat {label}…</p>
      {slow && <p role="status">Pemuatan lebih lama dari biasanya. Menu lain tetap dapat dipilih. Jika perlu memuat ulang halaman, pastikan perubahan yang belum disimpan sudah diamankan.</p>}
      <div className="wsSkHero" aria-hidden="true"><i className="w40" /><i className="w70 tall" /><i className="w30" /></div>
      <div className="wsSkGrid" aria-hidden="true">{[0, 1, 2, 3].map((k) => <div key={k} className="wsSkCard"><i className="w50" /><i className="w30 tall" /></div>)}</div>
      <div className="wsSkPanel" aria-hidden="true">{[0, 1, 2, 3, 4].map((k) => <i key={k} className={k % 2 ? 'w80' : 'w100'} />)}</div>
    </div>
  )
}
