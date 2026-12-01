import test from 'node:test'
import assert from 'node:assert/strict'
import { REALCOST_COST_COMPONENTS } from '../lib/aureka/realcost-engine.ts'
import { realcostWorksheetGrid } from '../lib/aureka/realcost-worksheet-grid.ts'
import { realcostBatch } from '../lib/aureka/realcost-worker-protocol.ts'
import { prepareRealcostImport } from '../lib/aureka/realcost-xlsx-import.ts'
import { checkRealcostZipBudget } from '../lib/aureka/realcost-zip-budget.ts'
import { webcrypto } from 'node:crypto'
if (!globalThis.crypto) globalThis.crypto = webcrypto

test('non-source worksheet is not materialized; sparse row and column numbers are retained', async () => {
  let scans = 0
  const irrelevant = {name:'Notes',rowCount:50000,columnCount:150,getRow:()=>({values:[]}),eachRow:()=>{scans++}}
  assert.equal(realcostWorksheetGrid(irrelevant),null)
  assert.equal(scans,0)
  const headers = ['ADMISSION_DATE','DISCHARGE_DATE','INACBG','TARIF_INACBG','TARIF_RS','TOTAL_TARIF','LOS',...REALCOST_COST_COMPONENTS.map(c=>c.key)]
  const h = [undefined,...headers]
  const v = [undefined,'2026-01-01','2026-01-02','A',0,0,0,1,...REALCOST_COST_COMPONENTS.map(()=>0)]
  const rows = new Map([[3,{values:h}],[50000,{values:v}]])
  const sheet = {name:'Data',rowCount:50000,columnCount:150,getRow:n=>rows.get(n)??{values:[]},eachRow:fn=>{for(const [n,row] of rows)fn(row,n)}}
  const grid = realcostWorksheetGrid(sheet)
  assert.equal(grid.length,50000)
  assert.equal(Object.keys(grid).length,2)
  const parsed = await prepareRealcostImport(grid,'Data')
  assert.equal(parsed.findings.header_row,3)
  assert.equal(parsed.findings.valid_rows,1)
  assert.equal(parsed.episodes[0].source_row,50000)
  assert.throws(()=>realcostWorksheetGrid({...sheet,columnCount:151}),/Dimensi/)
})

class FakeReader extends EventTarget {
  constructor(reply){ super(); this.reply=reply }
  postMessage(request){ queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:this.reply(request)}))) }
}
test('worker batch transport rejects partial or out-of-order data', async()=>{
  const ok = new FakeReader(r=>({kind:'batch',offset:r.offset,episodes:[{id:'x'}],identities:[{episode_id:'x'}]}))
  assert.equal((await realcostBatch(ok,250,1)).offset,250)
  const partial = new FakeReader(r=>({kind:'batch',offset:r.offset,episodes:[],identities:[]}))
  await assert.rejects(realcostBatch(partial,250,1),/tidak lengkap/)
  const wrong = new FakeReader(r=>({kind:'batch',offset:r.offset+1,episodes:[{}],identities:[{}]}))
  await assert.rejects(realcostBatch(wrong,250,1),/tidak lengkap/)
})

test('real XLSX decoding preserves sparse source rows and formula results', async () => {
  const module = await import('exceljs-hardened')
  const ExcelJS = module.default ?? module
  const book = new ExcelJS.Workbook()
  book.addWorksheet('Notes').getCell('A1').value = 'Synthetic note'
  const sheet = book.addWorksheet('Data')
  const headers = ['ADMISSION_DATE','DISCHARGE_DATE','INACBG','TARIF_INACBG','TARIF_RS','TOTAL_TARIF','LOS',...REALCOST_COST_COMPONENTS.map(c=>c.key)]
  sheet.getRow(3).values = headers
  sheet.getRow(1000).values = ['2026-01-01','2026-01-02','A',0,0,0,{formula:'1+1',result:2},...REALCOST_COST_COMPONENTS.map(()=>0)]
  const encoded = await book.xlsx.writeBuffer()
  const archive = Uint8Array.from(new Uint8Array(encoded)).buffer
  checkRealcostZipBudget(archive)
  const tampered = archive.slice(0)
  const view = new DataView(tampered)
  const eocd = view.byteLength - 22
  const centralOffset = view.getUint32(eocd + 16, true)
  view.setUint32(centralOffset + 24, 200 * 1024 * 1024, true)
  assert.throws(()=>checkRealcostZipBudget(tampered),/terlalu besar/)
  assert.throws(()=>checkRealcostZipBudget(new ArrayBuffer(22)),/tidak valid/)
  const decoded = new ExcelJS.Workbook()
  await decoded.xlsx.load(encoded)
  assert.equal(realcostWorksheetGrid(decoded.worksheets[0]),null)
  const grid = realcostWorksheetGrid(decoded.worksheets[1])
  const result = await prepareRealcostImport(grid,'Data')
  assert.equal(result.findings.valid_rows,1)
  assert.equal(result.episodes[0].source_row,1000)
  assert.equal(result.episodes[0].los,2)
})
