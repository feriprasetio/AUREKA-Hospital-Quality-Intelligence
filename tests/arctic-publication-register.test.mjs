import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=readFileSync(new URL('../components/governance/PublicPublicationDesk.tsx',import.meta.url),'utf8')
test('legacy register is read-only and live source status is separate',()=>{
 assert.match(source,/label="Register snapshot publikasi"/)
 assert.match(source,/aureka_manage_public_portal_snapshots/)
 assert.match(source,/publicFeedRequest\.load/)
 assert.match(source,/registerError\?<p role="alert"/)
 assert.doesNotMatch(source,/aureka_(?:stage|approve|withdraw|auto_sync)_public|setInterval\(|aureka_set_public_auto_policy/)
})
