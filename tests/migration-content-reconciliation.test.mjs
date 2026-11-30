import test from 'node:test'
import assert from 'node:assert/strict'
import {gitBlobHash,compareContent} from '../scripts/audit-supabase-migration-content.mjs'
import {readFileSync} from 'node:fs'
test('Git blob digest matches Git object format',()=>assert.equal(gitBlobHash('hello\n'),'ce013625030ba8dba906f756967f9e9ca394464a'))
test('matching name is not proof; exact reconstructed content and ambiguity remain distinguishable',()=>{
 const a=gitBlobHash('select 1;'),b=gitBlobHash('select 2;'),c=gitBlobHash('select 3;')
 const result=compareContent([{version:'20261101000000',name:'same',blob:a},{version:'20261101000001',name:'other',blob:b},{version:'20261101000002',name:'ambiguous',blob:c}],[
 {version:'20261101000000',name:'same',blobs:{joined:b}},
 {version:'20261102000000',name:'renamed',blobs:{joined:c}},
 {version:'20261102000001',name:'renamed_again',blobs:{joined_newline:c}}
 ])
 assert.equal(result.summary.unmatchedContentFiles,1);assert.equal(result.summary.ambiguousContentMatchedFiles,1);assert.equal(result.rows[1].contentMatches[0].version,'20261101000000')
})
test('production evidence snapshot remains reproducible',()=>{
 const data=JSON.parse(readFileSync(new URL('../docs/engineering/migration-content-evidence-2026-11-29.json',import.meta.url),'utf8'))
 const s=compareContent(data.repository,data.production).summary
 assert.deepEqual(s,{repositoryFiles:254,productionLedgerEntries:260,matchingVersion:125,contentMatchedFiles:172,uniqueContentMatchedFiles:171,ambiguousContentMatchedFiles:1,uniqueDifferentVersionContentMatches:86,unmatchedContentFiles:82,unmatchedProductionEntries:87})
})
