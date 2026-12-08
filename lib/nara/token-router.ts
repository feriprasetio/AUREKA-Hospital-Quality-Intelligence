import type { AttachmentSummary } from '../../supabase/functions/aureka-tanya/attachment-summary.ts'
import type { NaraModuleSlug } from './modules.ts'

export { orderNaraProviders } from '../../supabase/functions/aureka-tanya/modules.ts'
export { buildCacheKey } from '../../supabase/functions/aureka-tanya/cache-key.ts'

export function buildNaraContext(params: { unit?: number; period?: number; module?: NaraModuleSlug; attachment?: AttachmentSummary }) {
  return {
    ...(params.unit == null ? {} : { room_id: params.unit }),
    ...(params.period == null ? {} : { period_scope: params.period }),
    ...(params.module ? { module_slug: params.module } : {}),
    ...(params.attachment ? { attachment_summary: params.attachment } : {}),
  }
}
