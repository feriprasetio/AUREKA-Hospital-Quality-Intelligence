/** Presentation helpers; never grant access or persist clinical content. */
export const IKP_DRAFT_TTL = 7 * 24 * 60 * 60 * 1000
export const IKP_LOCAL_DRAFT_EVENT = 'aureka-ikp-local-draft-change'
export const IKP_REGISTER_EVENT = 'aureka-ikp-register-change'

export function hasLocalIncidentDraft(storage: Pick<Storage, 'length' | 'key' | 'getItem'>, userId: string, now = Date.now()): boolean {
  if (!userId) return false
  const prefix = 'aureka-ikp-draft:' + userId + ':'
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (!key?.startsWith(prefix)) continue
      try {
        const entry: unknown = JSON.parse(storage.getItem(key) || 'null')
        if (!entry || typeof entry !== 'object' || !('savedAt' in entry)) continue
        const at = entry.savedAt
        if (typeof at === 'number' && Number.isFinite(at) && at <= now && now - at <= IKP_DRAFT_TTL) return true
      } catch { /* Invalid storage entry is not a draft indicator. */ }
    }
  } catch { /* Storage may be blocked. */ }
  return false
}
