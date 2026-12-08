import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveNaraOriginal, deleteNaraSession } from '../lib/nara/supabase-store.ts'

test('original bytes stay out of the metadata RPC and upload only to a reserved path', async () => {
  const calls = []
  const file = new File(['column\nvalue'], 'test.csv', { type: 'application/octet-stream' })
  const client = {
    async rpc(name, body) {
      calls.push([name, body])
      return { data: 'owner/session/turn/hash' }
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, 'nara-uploads')
        return { async upload(path, content, options) {
          assert.equal(content.type, 'text/csv')
          calls.push([path, await content.text(), options])
          return { error: null }
        } }
      },
    },
  }
  assert.equal(await archiveNaraOriginal(client, 'session', 'turn', file, {
    fileName: file.name, fileHash: 'a'.repeat(64), mimeType: 'text/csv', originalBytes: file.size,
  }), true)
  assert.equal(calls[0][0], 'nara_reserve_original')
  assert.equal(Object.values(calls[0][1]).some(value => value instanceof Blob), false)
  assert.deepEqual(calls[1], ['owner/session/turn/hash', 'column\nvalue', { contentType: 'text/csv', upsert: true }])
})

test('a failed Storage deletion leaves the session available for a cleanup retry', async () => {
  const calls = []
  let fail = true
  const client = {
    async rpc(name) { calls.push(name); return { data: ['owner/session/turn/hash'], error: null } },
    storage: { from: () => ({ async remove(paths) { calls.push(paths); return { error: fail ? {} : null } } }) },
  }
  assert.equal(await deleteNaraSession(client, 'session'), false)
  assert.deepEqual(calls, ['nara_prepare_session_delete', ['owner/session/turn/hash']])
  fail = false
  assert.equal(await deleteNaraSession(client, 'session'), true)
  assert.equal(calls.at(-1), 'nara_delete_session')
})


test('missing persistence RPC never claims a server-side deletion succeeded', async () => {
  const client = { async rpc() { return { error: { code: 'PGRST202' } } } }
  assert.equal(await deleteNaraSession(client, 'session'), false)
})
