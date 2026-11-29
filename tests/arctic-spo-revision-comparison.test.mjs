import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveSpoRevisions,compareSpoRevisions} from '../lib/aureka/spo-revision-comparison.ts'
const row={id:'a',document_number:'SPO/01',revision_number:'00',title:'SPO',status:'approved',page_count:1,issue_date:'2026-01-01',understanding:'A',purpose:'B',policy:'C',procedure_steps:[{step_number:1,content:'Langkah A'}],related_units:['IGD'],flowchart:null,updated_at:'2026-01-01T00:00:00Z'}
const next={...row,id:'b',revision_number:'01',procedure_steps:[{step_number:1,content:'Langkah B'}],updated_at:'2026-02-01T00:00:00Z'}
test('SPO revision comparison uses exact document number and persisted revision identity',()=>{
 assert.deepEqual(resolveSpoRevisions([row,next,{...next,id:'c',document_number:'SPO/02'}],row).rows.map(r=>r.id),['b','a'])
 assert.equal(resolveSpoRevisions([row,next,{...next,id:'c'}],row).ambiguous,true)
 assert.equal(resolveSpoRevisions([row,next],{...row,updated_at:'stale'}).ambiguous,true)
 assert.deepEqual(resolveSpoRevisions([row,next],{...row,document_number:null}).rows,[])
 assert.equal(compareSpoRevisions(row,{...next,document_number:'other'}),null)
 assert.equal(compareSpoRevisions(row,row),null)
})
test('SPO revision comparison shows changed stored content without inferring clinical correctness',()=>{
 const diff=compareSpoRevisions(row,next)
 assert.deepEqual(diff.filter(r=>r.changed).map(r=>r.label),['Prosedur (urutan tersimpan)'])
 assert.equal(diff.find(r=>r.changed).before,'1. Langkah A')
 assert.equal(diff.find(r=>r.changed).after,'1. Langkah B')
 assert.equal(compareSpoRevisions(row,{...next,status:'draft',related_units:['ICU']}).filter(r=>r.changed).length,3)
})
