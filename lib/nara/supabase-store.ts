import type { SupabaseClient } from '@supabase/supabase-js'
import type { DistilledAttachment } from './file-distiller'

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

export async function listNaraSessions(client: SupabaseClient, userId: string) {
  const { data } = await client.from('nara_sessions').select('id,title,updated_at')
    .eq('user_id', userId).order('updated_at', { ascending: false }).limit(50)
  return data ?? []
}

export async function loadNaraMessages(client: SupabaseClient, userId: string, sessionId: string) {
  const { data } = await client.from('nara_messages').select('role,content,artifact_json')
    .eq('user_id', userId).eq('session_id', sessionId).order('id', { ascending: false }).limit(60)
  return (data ?? []).reverse()
}

export async function listNaraOriginals(client: SupabaseClient, sessionId: string): Promise<{ file_name: string; storage_path: string }[]> {
  const { data } = await client.rpc('nara_list_originals', { p_session_id: sessionId })
  return Array.isArray(data) ? data : []
}
