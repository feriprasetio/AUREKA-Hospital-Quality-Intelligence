'use client'

import { useEffect } from 'react'

/** Follow the active theme tokens without altering the desktop browser chrome. */
export default function MobileThemeColor() {
  useEffect(() => {
    const media = window.matchMedia('(max-width: 768px)')
    const root = document.documentElement
    const original = new Map<HTMLMetaElement, string>()
    const restore = () => {
      for (const [meta, color] of original) if (meta.isConnected) meta.content = color
      original.clear()
    }
    const sync = () => {
      if (!media.matches) { restore(); return }
      const styles = getComputedStyle(root)
      const color = styles.getPropertyValue('--topbar-bg').trim() || styles.getPropertyValue('--surface').trim()
      if (!color) return
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
        if (!original.has(meta)) original.set(meta, meta.content)
        if (meta.content !== color) meta.content = color
      }
    }
    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(sync)
    }
    const observer = new MutationObserver(schedule)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] })
    observer.observe(document.head, { childList: true })
    media.addEventListener('change', schedule)
    window.addEventListener('load', schedule)
    sync()
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      media.removeEventListener('change', schedule)
      window.removeEventListener('load', schedule)
      restore()
    }
  }, [])
  return null
}
