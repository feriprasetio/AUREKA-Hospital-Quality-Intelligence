import type { SupabaseClient } from '@supabase/supabase-js'
import type { DistilledAttachment } from './nara-attachments'

const NARA_UPLOADS = 'nara-uploads'

export async function archiveNaraOriginal(client: SupabaseClient, sessionId: string, turnId: string, file: File, summary: DistilledAttachment) {
  const { data: path, error: reserveError } = await client.rpc('nara_reserve_original', {
    p_session_id: sessionId,
    p_turn_id: turnId,
    p_file_name: Array.from(summary.fileName).slice(0, 160).join(''),
    p_file_hash: summary.fileHash,
    p_mime_type: summary.mimeType,
    p_original_bytes: summary.originalBytes,
  })
  if (reserveError || typeof path !== 'string') return false
  const contents = file.slice(0, file.size, summary.mimeType)
  const { error } = await client.storage.from(NARA_UPLOADS).upload(path, contents, { contentType: summary.mimeType, upsert: true })
  return !error
}

export async function deleteNaraSession(client: SupabaseClient, sessionId: string) {
  const { data: paths, error: prepareError } = await client.rpc('nara_prepare_session_delete', { p_session_id: sessionId })
  if (prepareError && prepareError.code !== 'PGRST202') return false
  if (Array.isArray(paths)) {
    for (let offset = 0; offset < paths.length; offset += 100) {
      const { error } = await client.storage.from(NARA_UPLOADS).remove(paths.slice(offset, offset + 100))
      if (error) return false
    }
  }
  const { error } = await client.rpc('nara_delete_session', { p_session_id: sessionId })
  return !error || error.code === 'PGRST202'
}

export async function fetchNaraOriginal(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage.from(NARA_UPLOADS).download(path)
  return error ? null : data
}
