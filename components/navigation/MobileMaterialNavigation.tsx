'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AurekaNavigationGroup } from '@/lib/aureka/module-registry'
import { localDay, parseSafetySnapshot } from '@/lib/aureka/actionable-dashboard'
import { hasLocalIncidentDraft, IKP_LOCAL_DRAFT_EVENT, IKP_REGISTER_EVENT } from '@/lib/ui/mobile-material'
import AurekaModal from '@/components/ui/AurekaModal'
import { ThemeMaterialChoices } from '@/components/navigation/SpatialNavigationSettings'

type Destination = AurekaNavigationGroup['items'][number]
type Target = { module: string; section: string }
type Props = {
  groups: readonly AurekaNavigationGroup[]
  active: string
  client: SupabaseClient
  userId: string
  roomId: number | null
  canOpen: (target: Target) => boolean
  onNavigate: (module: string, section: string) => boolean
  onSelect: (group: string, item: Destination) => void
  onNewIncident: () => void
  onNara: () => void
  onAccount: () => void
  onImport?: () => void
  onInbox: () => void
  onNotifications: () => void
  notificationCount: number
}

const tabs = [
  { module: 'home', section: 'overview', label: 'Ringkasan', path: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6' },
  { module: 'quality', section: 'quality-overview', label: 'Indikator', path: 'M4 20h16M6 16v-4m6 4V5m6 11V9' },
  { module: 'safety', section: 'incidents', label: 'Insiden', path: 'M12 3l9 5v5c0 4-5 7-9 9-4-2-9-5-9-9V8l9-5zM12 8v5m0 3h.01' },
  { module: 'risk', section: 'register', label: 'Risiko', path: 'M12 3 22 20H2L12 3zm0 6v4m0 3h.01' },
] as const

function Glyph({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg>
}

/** Alternative presentation of the same authorized destination registry. */
export default function MobileMaterialNavigation({ groups, active, client, userId, roomId, canOpen, onNavigate, onSelect, onNewIncident, onNara, onAccount, onImport, onInbox, onNotifications, notificationCount }: Props) {
  const [more, setMore] = useState(false)
  const [localDraft, setLocalDraft] = useState(false)
  const [remoteDraft, setRemoteDraft] = useState<{ scope: string; present: boolean } | null>(null)
  const safetyAllowed = canOpen({ module: 'safety', section: 'incidents' })
  const scope = JSON.stringify([userId, roomId])
  useEffect(() => {
    if (!safetyAllowed || !userId) { setLocalDraft(false); return }
    const refresh = () => { try { setLocalDraft(hasLocalIncidentDraft(window.localStorage, userId)) } catch { setLocalDraft(false) } }
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('aureka-ikp-draft:' + userId + ':')) refresh()
    }
    refresh()
    window.addEventListener(IKP_LOCAL_DRAFT_EVENT, refresh)
    window.addEventListener('storage', storage)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener(IKP_LOCAL_DRAFT_EVENT, refresh)
      window.removeEventListener('storage', storage)
      window.removeEventListener('focus', refresh)
    }
  }, [safetyAllowed, userId])
  useEffect(() => {
    setRemoteDraft(null)
    if (!safetyAllowed || !userId) return
    let request: AbortController | null = null
    const refresh = async () => {
      request?.abort()
      const controller = new AbortController()
      request = controller
      const year = Number(localDay().slice(0, 4))
      try {
        const result = await client.rpc('aureka_actionable_safety', { p_year: year, p_room: roomId, p_include_fmea: false }).abortSignal(controller.signal)
        if (controller.signal.aborted) return
        if (result.error) throw result.error
        setRemoteDraft({ scope, present: parseSafetySnapshot(result.data, year).draft_count > 0 })
      } catch {
        if (!controller.signal.aborted) setRemoteDraft(null)
      }
    }
    void refresh()
    window.addEventListener(IKP_REGISTER_EVENT, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      request?.abort()
      window.removeEventListener(IKP_REGISTER_EVENT, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [client, safetyAllowed, userId, roomId, scope])

  const visibleTabs = tabs.filter(tab => tab.module === 'home' || canOpen(tab))
  const draft = safetyAllowed && (localDraft || (remoteDraft?.scope === scope && remoteDraft.present))
  const moreActive = !visibleTabs.some(tab => tab.module === active)
  const close = () => setMore(false)
  const select = (module: string, section: string) => { if (onNavigate(module, section)) close() }
  const action = (callback: () => void) => { close(); callback() }
  const quickInput = active === 'quality' && canOpen({ module: 'quality', section: 'audit-indicators' })
  const quickReport = active === 'safety' && safetyAllowed

  return <>
    <nav id="arctic-spatial-navigation" className="materialMobileDock" aria-label="Navigasi utama AUREKA">
      {visibleTabs.map(tab => <button type="button" key={tab.module} aria-current={active === tab.module ? 'page' : undefined} onClick={() => select(tab.module, tab.section)}>
        <span className="materialMobileIndicator"><Glyph path={tab.path}/>{tab.module === 'safety' && draft && <i className="materialMobileBadge" aria-label="Ada draf IKP" role="img"/>}</span>
        <span>{tab.label}</span>
      </button>)}
      <button type="button" aria-current={moreActive ? 'page' : undefined} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore(true)}>
        <span className="materialMobileIndicator"><Glyph path="M5 12h.01M12 12h.01M19 12h.01"/></span><span>Lainnya</span>
      </button>
    </nav>
    <div className="materialMobileFabGroup">
      {quickReport && <button type="button" onClick={onNewIncident}>+ Lapor IKP</button>}
      {quickInput && <button type="button" onClick={() => select('quality', 'audit-indicators')}>+ Input Data</button>}
      {canOpen({ module: 'nara', section: '' }) && active !== 'nara' && <button type="button" onClick={onNara}><span aria-hidden="true">◆</span> NARA</button>}
    </div>
    <AurekaModal open={more} onClose={close} title="Lainnya" size="lg">
      <div className="materialMobileMenu">
        {groups.filter(group => group.items.some(item => item.status !== 'planned')).map(group => <section key={group.id}>
          <h3>{group.label}</h3>
          {group.items.filter(item => item.status !== 'planned').map(item => <button type="button" key={item.id} onClick={() => action(() => onSelect(group.id, item))}>{item.label}<span aria-hidden="true">›</span></button>)}
        </section>)}
        {canOpen({ module: 'safety', section: 'fmea-reactive' }) && <section><h3>Analisis insiden</h3><button type="button" onClick={() => select('safety', 'fmea-reactive')}>FMEA Reaktif<span aria-hidden="true">›</span></button></section>}
        <section><h3>Layanan dan akun</h3>
          {onImport && <button type="button" onClick={() => action(onImport)}>Impor data<span aria-hidden="true">›</span></button>}
          <button type="button" onClick={() => action(onInbox)}>Pusat Komunikasi<span aria-hidden="true">›</span></button>
          <button type="button" onClick={() => action(onNotifications)}>Notifikasi{notificationCount > 0 ? ' (' + notificationCount + ')' : ''}<span aria-hidden="true">›</span></button>
          <button type="button" onClick={() => action(onAccount)}>Akun dan profil<span aria-hidden="true">›</span></button>
        </section>
        <div className="spatialSettingsPanel"><ThemeMaterialChoices/></div>
      </div>
    </AurekaModal>
  </>
}
