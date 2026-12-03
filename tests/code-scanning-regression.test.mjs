import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseTableSortValue} from '../lib/aureka/table-sort-value.ts'
import {flowchartTextNodes} from '../lib/aureka/spo-flow-text.ts'
import {callBrowserFunction} from '../scripts/cdp-browser-call.mjs'

test('table numbers retain Indonesian separators, percentages, dates and record ordering',()=>{
  for(const [value,n] of [['1.234,5',1234.5],['85,7%',85.7],['-24',-24],['+5,25 %',5.25],['22-36-68',223668],['30/10/2026',Date.UTC(2026,9,30)]])assert.equal(parseTableSortValue(value).n,n,value)
  assert.equal(parseTableSortValue('42%%').n,null)
  assert.equal(parseTableSortValue('ABC').n,null)
})
test('flowchart extraction treats arrows and labels as plain text',()=>{
  assert.deepEqual(flowchartTextNodes('A[ Mulai ] --> B(Periksa) --> C{Selesai}'),['Mulai','Periksa','Selesai'])
  assert.deepEqual(flowchartTextNodes('A[<b>literal</b>]-->B[Catatan]'),['<b>literal</b>','Catatan'])
  assert.deepEqual(flowchartTextNodes('not a node'),[])
  assert.equal(flowchartTextNodes(Array.from({length:50},(_,i)=>'A'+i+'[x]').join('-->')).length,40)
})
test('browser test callbacks transmit variable input as separate CDP values',async()=>{
  const calls=[]
  const send=async(method,params)=>{calls.push({method,params});if(method==='Runtime.evaluate')return {result:{objectId:'browser-global'}};if(method==='Runtime.callFunctionOn')return {result:{value:true}};return {}}
  const unusual='quotes " and \' and line separators \u2028\u2029'
  const callback=function (selector,value) { return selector===value }
  assert.equal(await callBrowserFunction(send,callback,[unusual,unusual]),true)
  assert.equal(calls[0].params.expression,'globalThis')
  assert.equal(calls[1].params.functionDeclaration,callback.toString())
  assert.deepEqual(calls[1].params.arguments,[{value:unusual},{value:unusual}])
  assert.ok(!calls[1].params.functionDeclaration.includes(unusual))
  assert.equal(calls[2].method,'Runtime.releaseObject')
  const script=readFileSync(new URL('../scripts/check-workspace-ui.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(script,/\$\{JSON\.stringify\((?:selector|text|value|encoded|group\.label|staff\[0\]\.id)\)/)
})
test('browser callback exception is retained and remote object is released',async()=>{
  let released=false
  const send=async(method)=>{if(method==='Runtime.evaluate')return {result:{objectId:'global'}};if(method==='Runtime.callFunctionOn')return {exceptionDetails:{text:'synthetic exception'}};released=true;return {}}
  await assert.rejects(callBrowserFunction(send,function () {}),/synthetic exception/)
  assert.equal(released,true)
})
