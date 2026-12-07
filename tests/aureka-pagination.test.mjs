import test from 'node:test'
import assert from 'node:assert/strict'
import { readAllPages, readPagesWithLimit } from '../lib/aureka/pagination.ts'
import { readAllCreatedPages, createdCursorFilter } from '../lib/aureka/cursor-pagination.ts'

test('reads every page beyond the former 20,000-row cap', async () => {
  const total = 20321
  const calls = []
  const rows = await readAllPages(async (from, to) => {
    calls.push([from, to])
    const length = Math.max(0, Math.min(to + 1, total) - from)
    return { data: Array.from({ length }, (_, index) => from + index), error: null }
  }, 500)

  assert.equal(rows.length, total)
  assert.equal(rows[0], 0)
  assert.equal(rows.at(-1), total - 1)
  assert.equal(calls.length, 41)
  assert.deepEqual(calls[0], [0, 499])
  assert.deepEqual(calls.at(-1), [20000, 20499])
})

test('returns an empty array when the source has no rows', async () => {
  const rows = await readAllPages(async () => ({ data: [], error: null }))
  assert.deepEqual(rows, [])
})

test('propagates backend errors rather than returning partial data', async () => {
  const failure = new Error('database unavailable')
  let calls = 0
  await assert.rejects(
    readAllPages(async () => {
      calls += 1
      return { data: null, error: failure }
    }),
    (error) => error === failure,
  )
  assert.equal(calls, 1)
})

test('validates page size before querying', async () => {
  let called = false
  await assert.rejects(
    readAllPages(async () => {
      called = true
      return { data: [], error: null }
    }, 0),
    RangeError,
  )
  assert.equal(called, false)
})


test('bounded reads identify exact fits and block results truncated beyond the limit', async () => {
  for (const length of [3, 5, 6]) {
    const rows = Array.from({ length }, (_, index) => index)
    const result = await readPagesWithLimit(async (from, to) => ({
      data: rows.slice(from, to + 1), error: null,
    }), 5, 2)

    assert.deepEqual(result.rows, rows.slice(0, 5))
    assert.equal(result.capped, length > 5)
  }
})

test('seek pagination retains exact timestamp precision and handles ties without offsets',async()=>{
  const source=Array.from({length:1001},(_,i)=>({id:'00000000-0000-0000-0000-'+String(i+1).padStart(12,'0'),created_at:'2026-12-01T09:00:00.123456+00:00'}))
  const calls=[]
  const rows=await readAllCreatedPages(async(cursor,size)=>{
    calls.push(cursor)
    const offset=cursor?source.findIndex(r=>r.id===cursor.id)+1:0
    return {data:source.slice(offset,offset+size),error:null}
  },500)
  assert.deepEqual(rows,source)
  assert.equal(calls.length,3)
  assert.equal(calls[1].created_at,source[499].created_at)
  assert.match(createdCursorFilter(calls[1]),/id\.gt\./)
  assert.match(createdCursorFilter(calls[1],false),/id\.lt\./)
  assert.throws(()=>createdCursorFilter({created_at:'invalid',id:source[0].id}),TypeError)
})
test('seek rejects duplicate pages, malformed responses and cancelled reads',async()=>{
  const row={id:'00000000-0000-0000-0000-000000000001',created_at:'2026-12-01T09:00:00Z'}
  await assert.rejects(readAllCreatedPages(async()=>({data:[row],error:null}),1),/berulang/)
  await assert.rejects(readAllCreatedPages(async()=>({data:null,error:null})),TypeError)
  const controller=new AbortController()
  controller.abort()
  let called=false
  await assert.rejects(readAllCreatedPages(async()=>{called=true;return {data:[],error:null}},500,controller.signal))
  assert.equal(called,false)
})
