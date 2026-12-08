'use client'

import { useState } from 'react'

export default function NaraAvatar({ size = 40, interactive = false }: { size?: number; interactive?: boolean }) {
  const [position, setPosition] = useState(0)
  const portrait = <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden="true">
    <rect x="2" y="2" width="92" height="92" rx="29" fill="var(--brass, #d59659)" opacity=".24"/>
    <path d="M15 86c2-17 14-25 33-25s31 8 33 25c-9 5-20 8-33 8s-24-3-33-8Z" fill="#9b482c"/>
    <path d="M18 49c-2-18 7-29 18-33l-1-8 10 5 7-5 1 6c16 1 27 15 25 35l6 13-8-1 2 9-10-3c-8 11-33 11-42 0l-9 3 2-9-7 1Z" fill="#b45a35"/>
    <path d="M47 31c-9-7-23-2-24 11-1 9 6 19 16 21 4 9 14 9 18 0 10-2 17-12 16-21-1-13-15-18-25-11Z" fill="#57332b"/>
    <path d="M31 47c5-4 11-4 17 0 6-4 12-4 17 0-1 13-7 21-17 21s-16-8-17-21Z" fill="#d9946c"/>
    <path d="M45 50h.1m5 0h.1" stroke="#57332b" strokeWidth="2.5" strokeLinecap="round"/>
    <path d={position === 0 ? 'M41 57q7 5 14 0' : 'M40 56q8 10 16 0q-8 3-16 0Z'} fill="none" stroke="#57332b" strokeWidth="2" strokeLinecap="round"/>
    <g fill="#fff1dc"><circle cx="36" cy="40" r="4.5"/><circle cx="60" cy="40" r="4.5"/></g>
    <g fill="#30221d" transform={`translate(${position} 0)`}><circle cx="36" cy="40" r="2.5"/><circle cx="60" cy="40" r="2.5"/></g>
    <path d="M37 79l11 7 11-7" fill="none" stroke="#f0ba83" strokeWidth="2" strokeLinecap="round"/>
  </svg>
  return interactive
    ? <button type="button" className="naraMascot" aria-label="Sapa NARA, maskot Orangutan Kalimantan Barat" onClick={() => setPosition(value => value ? 0 : 1)} onPointerMove={event => {
      const bounds = event.currentTarget.getBoundingClientRect()
      setPosition(event.clientX < bounds.left + bounds.width / 2 ? -1 : 1)
    }} onPointerLeave={() => setPosition(0)}>{portrait}</button>
    : <span className="naraMascot" role="img" aria-label="NARA, Orangutan Kalimantan Barat">{portrait}</span>
}
