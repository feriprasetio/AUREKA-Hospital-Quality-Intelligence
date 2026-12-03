import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeCodeqlResults } from '../scripts/check-codeql-results.mjs'
const report = results => ({version:'2.1.0',runs:[{results}]})
test('CodeQL gate distinguishes successful execution from zero findings',()=>{
  assert.deepEqual(summarizeCodeqlResults([report([])]),{runs:1,total:0,rules:{}})
  const result=summarizeCodeqlResults([report([{ruleId:'js/incomplete-sanitization'},{ruleId:'js/bad-code-sanitization',kind:'fail'},{ruleId:'js/bad-code-sanitization',kind:'review'},{ruleId:'diagnostic',kind:'informational'}])])
  assert.deepEqual(result,{runs:1,total:3,rules:{'js/bad-code-sanitization':2,'js/incomplete-sanitization':1}})
})
test('missing or malformed scan evidence fails closed',()=>{
  for(const reports of [[],[{}],[{version:'2.1.0',runs:[{}]}],[report([{}])]])assert.throws(()=>summarizeCodeqlResults(reports))
})
