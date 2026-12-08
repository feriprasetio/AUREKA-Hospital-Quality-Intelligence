'use client'

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'

type WorkspaceTableViewportProps = {
  children: ReactNode
  className?: string
  label: string
  style?: CSSProperties
  dataFirst?: boolean
}

/** A keyboard-scrollable data region; controls appear only when columns overflow. */
export default function WorkspaceTableViewport({
  children,
  className = '',
  label,
  style,
  dataFirst = false,
}: WorkspaceTableViewportProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const viewportId = useId()
  const hintId = useId()
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const measure = () => {
      const left = viewport.scrollLeft > 1
      const right = viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1
      setEdges(previous => previous.left === left && previous.right === right ? previous : { left, right })
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(viewport)
    for (const child of Array.from(viewport.children)) observer?.observe(child)
    if (!observer) window.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
    }
  }, [children])

  // Di ponsel, tabel data dibaca sebagai kartu: tiap sel diberi label kolomnya (data-label).
  // Tabel isian (select/teks/centang di tengah) atau yang ditandai data-ak-cards="off" tetap berupa tabel.
  useEffect(() => {
    const viewport = viewportRef.current
    const table = viewport?.querySelector('table')
    if (!viewport || !table || table.getAttribute('data-ak-cards') === 'off') return
    const label = () => {
      const headerRows = table.tHead?.rows
      const headers = headerRows?.length === 1 ? Array.from(headerRows[0].cells) : []
      const heads = headers.every(cell => cell.colSpan === 1 && cell.rowSpan === 1)
        ? headers.map(cell => (cell.textContent || '').replace(/[↕▲▼]/g, '').trim())
        : []
      const rows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody > tr'))
      const editable = rows.some((tr) => tr.querySelector('select, textarea, input:not([type="checkbox"])') || Array.from(tr.children).some((td, i) => i > 0 && td.querySelector('input[type="checkbox"]')))
      const complexRows = rows.some(tr => Array.from(tr.cells).some(cell => cell.rowSpan > 1) || (tr.cells.length !== heads.length && !(tr.cells.length === 1 && tr.cells[0].colSpan === heads.length)))
      if (heads.length < 2 || editable || complexRows) { if (table.getAttribute('data-ak-cards') === 'on') table.removeAttribute('data-ak-cards'); return }
      if (headers.some(cell => cell.querySelector('button, input, select'))) table.setAttribute('data-ak-header-controls', 'true')
      else table.removeAttribute('data-ak-header-controls')
      if (table.getAttribute('data-ak-cards') !== 'on') table.setAttribute('data-ak-cards', 'on')
      const titleColumn = heads.findIndex(h => /^(nama|judul|indikator|diagnosis|diagnosa|risiko|insiden|kasus|uraian|kode|nomor laporan)\b/i.test(h))
      const statusColumn = heads.findIndex(h => /^status\b/i.test(h))
      const primary = titleColumn >= 0 ? titleColumn : heads.findIndex((h, i) => h && !/^(no\.?|#|aksi|pilih)$/i.test(h) && !table.querySelector(`tbody > tr > td:nth-child(${i + 1}) input`))
      rows.forEach((tr) => Array.from(tr.children).forEach((td, i) => {
        if ((td as HTMLTableCellElement).colSpan > 1) return
        const want = heads[i] || ''
        if (td.getAttribute('data-label') !== want) td.setAttribute('data-label', want)
        if (i === statusColumn) td.setAttribute('data-ak-status', '')
        else td.removeAttribute('data-ak-status')
        if (i === primary) { if (!td.hasAttribute('data-ak-primary')) td.setAttribute('data-ak-primary', '') } else if (td.hasAttribute('data-ak-primary')) td.removeAttribute('data-ak-primary')
      }))
    }
    label()
    if (typeof MutationObserver === 'undefined') return
    const mo = new MutationObserver(() => label())
    mo.observe(table, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [children])

  const scrollColumns = (direction: number, boundary = false) => {
    const viewport = viewportRef.current
    if (!viewport) return
    viewport.scrollBy({
      left: direction * (boundary ? viewport.scrollWidth : Math.max(180, viewport.clientWidth * .65)),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.aurekaMotion==='off' ? 'instant' : 'smooth',
    })
  }

  const overflows = edges.left || edges.right
  return (
    <div className="workspaceTableFrame" data-continuum-table-frame={dataFirst||undefined}>
      {overflows && (
        <div className="workspaceTableHint" role="group" aria-label="Geser kolom">
          <span id={hintId}>Geser untuk melihat kolom lainnya</span>
          <div>
            <button type="button" aria-controls={viewportId} aria-label={`Geser ${label} ke kiri`} disabled={!edges.left} onClick={() => scrollColumns(-1)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m11 5-5 5 5 5M6 10h9" /></svg>
            </button>
            <button type="button" aria-controls={viewportId} aria-label={`Geser ${label} ke kanan`} disabled={!edges.right} onClick={() => scrollColumns(1)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m9 5 5 5-5 5M5 10h9" /></svg>
            </button>
          </div>
        </div>
      )}
      <div
        ref={viewportRef}
        id={viewportId}
        aria-describedby={overflows ? hintId : undefined}
        className={`${className} workspaceTableViewport`}
        style={style}
        role="region"
        aria-label={label}
        tabIndex={0}
        data-continuum-table={dataFirst||undefined}
        onKeyDown={event=>{if(event.target!==event.currentTarget||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;if(event.key==='ArrowLeft'&&edges.left){event.preventDefault();scrollColumns(-1)}else if(event.key==='ArrowRight'&&edges.right){event.preventDefault();scrollColumns(1)}else if(event.key==='Home'&&edges.left){event.preventDefault();scrollColumns(-1,true)}else if(event.key==='End'&&edges.right){event.preventDefault();scrollColumns(1,true)}}}
      >
        {children}
      </div>
    </div>
  )
}
