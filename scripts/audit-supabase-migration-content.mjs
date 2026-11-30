import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
export function gitBlobHash(data){
 const b=Buffer.isBuffer(data)?data:Buffer.from(data,'utf8')
 return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')
}
const hex=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v)
const version=v=>typeof v==='string'&&/^\d{14}$/.test(v)
export function compareContent(repository,production){
 if(!Array.isArray(repository)||!Array.isArray(production))throw new Error('Expected arrays')
 const rs=new Set(),ds=new Set()
 for(const x of repository){if(!version(x.version)||rs.has(x.version)||typeof x.name!=='string'||!hex(x.blob))throw new Error('Invalid repository metadata');rs.add(x.version)}
 for(const x of production){if(!version(x.version)||ds.has(x.version)||typeof x.name!=='string'||!x.blobs||typeof x.blobs!=='object'||Object.values(x.blobs).some(v=>v!==null&&!hex(v)))throw new Error('Invalid ledger metadata');ds.add(x.version)}
 const rows=repository.map(x=>({repository:x,versionMatch:production.find(y=>y.version===x.version)?.version??null,nameCandidates:production.filter(y=>y.name===x.name).map(y=>y.version),contentMatches:production.flatMap(y=>{const variants=Object.keys(y.blobs).filter(k=>y.blobs[k]===x.blob);return variants.length?[{version:y.version,name:y.name,variants}]:[]})}))
 const summary={repositoryFiles:repository.length,productionLedgerEntries:production.length,matchingVersion:rows.filter(x=>x.versionMatch!==null).length,contentMatchedFiles:rows.filter(x=>x.contentMatches.length>0).length,uniqueContentMatchedFiles:rows.filter(x=>x.contentMatches.length===1).length,ambiguousContentMatchedFiles:rows.filter(x=>x.contentMatches.length>1).length,uniqueDifferentVersionContentMatches:rows.filter(x=>!x.versionMatch&&x.contentMatches.length===1).length,unmatchedContentFiles:rows.filter(x=>!x.contentMatches.length).length,unmatchedProductionEntries:production.filter(y=>!rows.some(x=>x.contentMatches.some(z=>z.version===y.version))).length}
 return {summary,rows}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1])){
 try{
  const input=JSON.parse(readFileSync(process.argv[2],'utf8'))
  const directory=new URL('../supabase/migrations/',import.meta.url)
  const repository=readdirSync(directory).filter(x=>x.endsWith('.sql')).map(filename=>{
   const m=/^(\d{14})_(.+)\.sql$/.exec(filename);if(!m)throw new Error('Invalid migration filename')
   return {version:m[1],name:m[2],blob:gitBlobHash(readFileSync(new URL(filename,directory)))}
  })
  const result=compareContent(repository,Array.isArray(input)?input:input.production)
  console.log(JSON.stringify(result,null,2))
  // All content matches still require independent schema and ordering review.
  if(result.summary.unmatchedContentFiles||result.summary.unmatchedProductionEntries||result.summary.ambiguousContentMatchedFiles||result.summary.uniqueDifferentVersionContentMatches)process.exitCode=1
 }catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=2}
}
