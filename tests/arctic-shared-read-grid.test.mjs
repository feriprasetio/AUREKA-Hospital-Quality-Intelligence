import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readGridRows,readGridPage,normalizeReadGridView,moveReadGridColumn,normalizeReadGridFilters} from '../lib/aureka/read-grid.ts'
const cols=[{id:'name',label:'Nama',value:r=>r.name},{id:'count',label:'Jumlah',value:r=>r.count}]
test('all loaded rows are searched and sorted before paging; null last in either direction',()=>{
 const rows=Array.from({length:61},(_,i)=>({id:i,name:'Unit '+i,count:i===60?null:i}))
 const snapshot=JSON.stringify(rows)
 assert.equal(readGridPage(rows,cols,'Unit 59',[],1,15).rows[0].id,59)
 const page=readGridPage(rows,cols,'',[{key:'count',direction:-1}],1,15)
 assert.equal(page.rows[0].id,59);assert.equal(page.total,61);assert.equal(page.rows.length,15)
 assert.equal(readGridRows(rows,cols,'',[{key:'count',direction:-1}]).at(-1).id,60)
 assert.equal(JSON.stringify(rows),snapshot)
})
test('search does not inspect arbitrary or unlisted fields; invalid criteria ignored',()=>{
 const rows=[{name:'A',count:1,secret:'hidden'},{name:'A',count:2}]
 assert.deepEqual(readGridRows(rows,cols,'hidden',[]),[])
 assert.deepEqual(readGridRows(rows,cols,'',[{key:'secret',direction:1}]),rows)
 assert.equal(readGridRows(rows,cols,'a',[{key:'name',direction:1},{key:'count',direction:-1}])[0].count,2)
})

test('shared view pins first identity, keeps required columns, strips hidden sorts and rejects unknown metadata',()=>{
 const display=[{id:'id',label:'ID'},{id:'name',label:'Name',required:true},{id:'count',label:'Count'},{id:'detail',label:'Detail'}]
 const view=normalizeReadGridView({order:['count','id','unknown','name'],hidden:['id','name','count','unknown'],sort:[{key:'count',direction:1},{key:'name',direction:-1},{key:'secret',direction:1}],size:999},display,['name','count'])
 assert.deepEqual(view,{order:['id','count','name','detail'],hidden:['count'],sort:[{key:'name',direction:-1}],size:25})
 assert.deepEqual(moveReadGridColumn(view.order,'id',1),view.order)
 assert.deepEqual(moveReadGridColumn(view.order,'name',-1),['id','name','count','detail'])
 assert.deepEqual(view.order,['id','count','name','detail'])
})

test('typed grid filters use explicit enums and inclusive numeric/date bounds before pagination',()=>{
 const columns=[{id:'status',label:'Status',value:r=>r.status,filter:{kind:'enum',options:['Aktif','Selesai']}},{id:'count',label:'Jumlah',value:r=>r.count,filter:{kind:'number'}},{id:'date',label:'Tanggal',value:r=>r.date,filter:{kind:'date'}}]
 const rows=[{status:'Aktif',count:0,date:'2026-01-01'},{status:'Aktif',count:5,date:'2026-02-01'},{status:'Selesai',count:5,date:'2026-02-01'},{status:'Aktif',count:null,date:'2026-02-01'},{status:'Aktif',count:5,date:'2026-02-30'}]
 const filters=[{key:'status',value:'Aktif'},{key:'count',value:'0',end:'5'},{key:'date',value:'2026-01-01',end:'2026-02-01'}]
 assert.deepEqual(readGridPage(rows,columns,'',[],1,15,filters).rows,rows.slice(0,2))
 assert.deepEqual(normalizeReadGridFilters([{key:'unknown',value:'x'},{key:'status',value:'private'},{key:'count',value:'10',end:'2'},{key:'date',value:'2026-02-30'}],columns),[])
 assert.deepEqual(normalizeReadGridFilters(filters,columns.filter(c=>c.id!=='status')).map(f=>f.key),['count','date'])
 assert.deepEqual(readGridRows(rows,columns,'',[],[{key:'count',value:'',end:'0'}]),[rows[0]])
 assert.equal(readGridRows(rows,columns,'',[],[{key:'status',value:'Selesai'}]).length,1)
})


test('shared read grid exposes a bounded pager and clears search without altering filters',()=>{
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
 const grid=read('components/workspace/ContinuumReadGrid.tsx')
 const viewport=read('components/workspace/WorkspaceTableViewport.tsx')
 const css=read('app/workspace-desk.css')
 assert.match(grid,/aria-label="Halaman pertama" disabled=\{view.current<=1\}/)
 assert.match(grid,/aria-label="Halaman terakhir" disabled=\{view.current>=view.pages\}/)
 assert.match(grid,/data-read-grid-page>Hal\. \{view.current\} \/ \{view.pages\}/)
 assert.match(grid,/if\(page!==view.current\)setPage\(view.current\)/)
 assert.match(grid,/aria-label="Hapus kata pencarian" onClick=\{\(\)=>\{setQuery\(''\);setPage\(1\)\}\}/)
 assert.match(viewport,/aria-describedby=\{overflows \? hintId : undefined\}/)
 assert.match(viewport,/complexRows/)
 assert.match(viewport,/cell.rowSpan > 1/)
 assert.match(viewport,/event.key==='Home'&&edges.left/)
 assert.match(viewport,/event.key==='End'&&edges.right/)
 assert.match(css,/\.workspaceTableHint button \{ width: 44px; height: 44px; min-height: 44px;/)
})


test('sort projection evaluates each selected column once per row and preserves stable ordering',()=>{
 const rows=Array.from({length:2000},(_,id)=>Object.freeze({id,value:id%13===0?null:(id*37)%29,group:id%3}))
 let valueReads=0,groupReads=0
 const columns=[{id:'value',label:'Nilai',value:r=>{valueReads++;return r.value}},{id:'group',label:'Kelompok',value:r=>{groupReads++;return r.group}}]
 const expected=[...rows].sort((a,b)=>{
   if(a.value===null||b.value===null){if(a.value!==b.value)return a.value===null?1:-1}
   else if(a.value!==b.value)return b.value-a.value
   return a.group-b.group||a.id-b.id
 })
 const sorted=readGridRows(rows,columns,'',[{key:'value',direction:-1},{key:'group',direction:1}])
 assert.deepEqual(sorted,expected)
 assert.equal(valueReads,rows.length)
 assert.equal(groupReads,rows.length)
 assert.equal(rows[0].id,0)
})
