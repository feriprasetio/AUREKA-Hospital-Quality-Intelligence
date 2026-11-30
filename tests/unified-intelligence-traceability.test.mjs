import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
test('DOCX traceability register preserves all 100 IDs and 18 canonical engines',()=>{
 const doc=readFileSync(new URL('../docs/UNIFIED_INTELLIGENCE_DELIVERY.md',import.meta.url),'utf8')
 const rows=doc.split('\n').filter(x=>/^\| I\d{3} \|/.test(x)).map(x=>x.split('|').slice(1,-1).map(y=>y.trim()))
 assert.equal(rows.length,100)
 assert.deepEqual(rows.map(x=>x[0]),Array.from({length:100},(_,i)=>'I'+String(i+1).padStart(3,'0')))
 const engines=new Set(rows.flatMap(x=>x[1].split('/')))
 assert.deepEqual([...engines].sort(),Array.from({length:18},(_,i)=>'E'+String(i+1).padStart(2,'0')))
 assert.ok(rows.every(x=>['P','U','B'].includes(x[3])&&x[5]))
 for(const [,f] of doc.matchAll(/\]\((engineering\/[^)]+\.md)\)/g))assert.ok(existsSync(new URL('../docs/'+f,import.meta.url)),f)
 assert.match(doc,/Accepted = \*\*0\/100 documented\*\*/)
})
