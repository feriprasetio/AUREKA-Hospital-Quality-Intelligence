'use client'

import { Children, useEffect, useRef, useState, type ReactNode } from 'react'
import { fullyVisibleKpiIndex } from './mobile-kpi-visibility'

export default function MobileKpiCarousel({ children }: { children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  const count = Children.toArray(children).length
  const [active, setActive] = useState(0)
  useEffect(() => {
    const element = strip.current
    if (!element) return
    const measure = () => {
      // A pagination dot must not announce a card as current while its
      // trailing edge is still clipped during smooth scrolling.
      const best = fullyVisibleKpiIndex(element.getBoundingClientRect(),
        Array.from(element.children, child => child.getBoundingClientRect()))
      if (best !== null) setActive(best)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    element.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer?.disconnect()
      element.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [count])
  const go = (index: number) => {
    const element = strip.current
    const child = element?.children[index]
    if (!element || !child) return
    // A dot is a direct page selection, not a gesture. Commit the position in
    // one step so aria-current and the fully reachable card cannot diverge
    // during a smooth animation. Native touch scrolling keeps its own physics.
    element.scrollTo({ left: element.scrollLeft + child.getBoundingClientRect().left - element.getBoundingClientRect().left, behavior: 'instant' })
  }
  return <>
    <div className="adKpis" ref={strip}>{children}</div>
    {count > 1 && <div className="adKpiDots" role="group" aria-label="Pilih ringkasan kinerja">{Array.from({ length: count }, (_, index) => <button type="button" key={index} aria-label={'Ringkasan ' + (index + 1) + ' dari ' + count} aria-current={active === index ? 'true' : undefined} onClick={() => go(index)}><span/></button>)}</div>}
  </>
}
