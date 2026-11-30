import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../components/governance/PublicPublicationDesk.tsx',import.meta.url),'utf8')
test('publication register keeps existing review guard and source recheck',()=>{
 assert.match(source,/label="Register snapshot publikasi" dataFirst/)
 assert.match(source,/item.created_by===userId/)
 assert.match(source,/publicationPayloadMatches\(item.payload,fresh\)/)
 assert.match(source,/aureka_approve_public_portal_snapshot/)
 assert.match(source,/aureka_withdraw_public_portal_snapshot/)
 assert.match(source,/registerError\?<p role="alert"/)
 assert.match(source,/seq!==request.current/)
 assert.match(source,/Data sumber lengkap \(JSON, baca-saja\)/)
})
