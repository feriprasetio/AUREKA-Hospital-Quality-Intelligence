import type { RealcostPreparedImport } from './realcost-xlsx-import.ts'

export type RealcostReadRequest =
  | { kind: 'read'; buffer: ArrayBuffer }
  | { kind: 'batch'; offset: number; size: number }

export type RealcostReadReply =
  | { kind: 'progress'; label: string }
  | { kind: 'ready'; findings: RealcostPreparedImport['findings']; sourceHash: string }
  | { kind: 'batch'; offset: number; episodes: RealcostPreparedImport['episodes']; identities: RealcostPreparedImport['identities'] }
  | { kind: 'error'; message: string }

export function realcostBatch(reader: Worker, offset: number, size: number): Promise<Extract<RealcostReadReply, { kind: 'batch' }>> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer)
      reader.removeEventListener('message', onMessage)
      reader.removeEventListener('error', onError)
      reader.removeEventListener('messageerror', onError)
    }
    const fail = (message: string) => { cleanup(); reject(new Error(message)) }
    const onError = () => fail('Pembaca Realcost terhenti. Pilih ulang workbook.')
    const onMessage = (event: MessageEvent<RealcostReadReply>) => {
      const reply = event.data
      if (reply.kind === 'error') { fail(reply.message); return }
      if (reply.kind !== 'batch') return
      if (reply.offset !== offset || reply.episodes.length !== size || reply.identities.length !== size) {
        fail('Batch pembaca Realcost tidak lengkap.'); return
      }
      cleanup()
      resolve(reply)
    }
    const timer = setTimeout(onError, 30000)
    reader.addEventListener('message', onMessage)
    reader.addEventListener('error', onError)
    reader.addEventListener('messageerror', onError)
    try { reader.postMessage({ kind: 'batch', offset, size } satisfies RealcostReadRequest) }
    catch { onError() }
  })
}
