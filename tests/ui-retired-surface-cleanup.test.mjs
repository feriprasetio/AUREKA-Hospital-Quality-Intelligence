import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root),'utf8')
function walk(path){
 return readdirSync(new URL(path+'/',root),{withFileTypes:true}).flatMap(entry=>{
  const p=join(path,entry.name)
  return entry.isDirectory()?walk(p):/\.(?:tsx?|jsx?|mjs|html)$/.test(p)?[p]:[]
 })
}
test('retired public and authentication shells are not rendered by runtime source',()=>{
 const retired=/\b(?:a2-landing|a2-aurora|publicLandingRedesign|authPage|authProfessional|hlPwBtn)\b/
 for(const file of ['app','components','lib'].flatMap(walk))assert.doesNotMatch(read(file),retired,'Retired UI reference: '+file)
 assert.match(read('components/PublicLandingPage.tsx'),/className="aurekaPublic"/)
 assert.match(read('components/HomeClient.tsx'),/className="authArctic/)
 assert.match(read('components/GeneralSettings.tsx'),/pwHead/)
})
test('legacy animation sheet is deleted and password controls keep a dedicated import',()=>{
 const css=read('app/aureka-global.css')
 assert.ok(!existsSync(new URL('app/landing-motion.css',root)))
 assert.doesNotMatch(css,/landing-motion\.css/)
 assert.match(css,/@import '\.\/account-password\.css';/)
 assert.match(read('app/account-password.css'),/\.pwMeterBar/)
 const imports=[...css.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map(x=>x[1])
 assert.equal(new Set(imports).size,imports.length,'Duplicate global stylesheet import')
 assert.doesNotMatch(read('app/aureka-landing.css'),/\.a2-landing/)
 assert.doesNotMatch(read('app/public-landing-auth-redesign.css'),/\.publicLandingRedesign/)
})
