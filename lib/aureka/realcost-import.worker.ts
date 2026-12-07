import { REALCOST_WASM_MIN_ROWS, type RealcostReconciler } from './realcost-engine.ts'
import { createWasmRealcostReconciler } from './wasm-realcost.ts'
import { hashRealcostWorkbook, prepareRealcostImport, type RealcostPreparedImport } from './realcost-xlsx-import.ts'
import { realcostWorksheetGrid, type RealcostWorksheet } from './realcost-worksheet-grid.ts'
import { checkRealcostZipBudget } from './realcost-zip-budget.ts'
import type { RealcostReadRequest, RealcostReadReply } from './realcost-worker-protocol.ts'

const scope = globalThis as unknown as {
  aurekaRealcostWasmAvailable?: boolean
  onmessage: ((event: MessageEvent<RealcostReadRequest>) => void) | null
  postMessage: (message: RealcostReadReply) => void
}
let prepared: RealcostPreparedImport | null = null
let reading = false
let wasm: Promise<RealcostReconciler | undefined> | undefined
function backend(): Promise<RealcostReconciler | undefined>{
  if(!scope.aurekaRealcostWasmAvailable||typeof WebAssembly==='undefined')return Promise.resolve(undefined)
  return wasm??=(async()=>{
    try{
      const response=await fetch(new URL('./aureka_engine.wasm',globalThis.location.href))
      if(!response.ok)return undefined
      const {instance}=await WebAssembly.instantiate(await response.arrayBuffer())
      return createWasmRealcostReconciler(instance.exports)
    }catch{return undefined}
  })()
}
const send = (message: RealcostReadReply) => scope.postMessage(message)
const progress = (label: string) => send({ kind: 'progress', label })

async function read(buffer: ArrayBuffer) {
  prepared = null
  reading = true
  try {
    progress('Memeriksa ukuran isi workbook')
    checkRealcostZipBudget(buffer)
    progress('Membuka workbook Excel')
    const ExcelJS = (globalThis as unknown as { ExcelJS?: { Workbook: new () => any } }).ExcelJS
    if (!ExcelJS) throw new Error('Mesin Excel tidak tersedia. Muat ulang aplikasi.')
    const workbook = new ExcelJS.Workbook()
    const sourceHash = await hashRealcostWorkbook(buffer)
    try { await workbook.xlsx.load(buffer) }
    catch { throw new Error('Workbook Excel gagal dibuka. Pastikan berkas .xlsx valid dan tidak rusak.') }
    const sheets = workbook.worksheets as RealcostWorksheet[]
    if (!sheets?.length || sheets.length > 50) throw new Error('Workbook kosong atau jumlah worksheet tidak wajar.')
    // Preserve the existing per-sheet safety contract, even for non-source sheets.
    if (sheets.some(sheet => sheet.rowCount > 50000 || sheet.columnCount > 150)) {
      throw new Error('Dimensi worksheet melewati batas aman (50.000 baris dan 150 kolom).')
    }
    const candidateErrors: string[] = []
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i]
      progress('Memeriksa worksheet ' + (i + 1) + ' dari ' + sheets.length)
      try {
        const grid = realcostWorksheetGrid(sheet)
        if (!grid) continue
        const accelerate=grid.length>=REALCOST_WASM_MIN_ROWS?await backend():undefined
        prepared = await prepareRealcostImport(grid, sheet.name, (processed, total) => {
          progress('Memvalidasi baris ' + processed + ' dari ' + total)
        }, accelerate)
        break
      } catch (error) {
        // Parser errors describe row numbers and field names, never raw cell contents.
        if (candidateErrors.length < 3) candidateErrors.push(error instanceof Error ? error.message : 'Struktur tidak dikenali.')
      }
    }
    if (!prepared) throw new Error('Sheet sumber Realcost tidak ditemukan atau tidak valid. ' + candidateErrors.join(' | '))
    if (prepared.findings.invalid_rows > 0) {
      prepared.findings.errors.unshift('Impor diblokir sampai seluruh baris sumber diperbaiki. Baris yang tidak valid tidak diabaikan otomatis.')
    }
    send({ kind: 'ready', findings: prepared.findings, sourceHash })
  } catch (error) {
    prepared = null
    send({ kind: 'error', message: error instanceof Error ? error.message : 'Workbook Realcost tidak dapat dibaca.' })
  } finally { reading = false }
}

scope.onmessage = event => {
  const request = event.data
  if (request.kind === 'read') {
    if (!reading) void read(request.buffer)
    return
  }
  if (request.kind === 'batch') {
    const { offset, size } = request
    if (!prepared || reading || prepared.findings.invalid_rows > 0 || !Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 1 || size > 250 || offset + size > prepared.episodes.length) {
      send({ kind: 'error', message: 'Batch Realcost tidak tersedia atau belum lolos validasi.' })
      return
    }
    send({ kind: 'batch', offset, episodes: prepared.episodes.slice(offset, offset + size), identities: prepared.identities.slice(offset, offset + size) })
  }
}
