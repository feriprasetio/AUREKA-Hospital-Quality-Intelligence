import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const s=readFileSync(new URL('../components/GeneralSettings.tsx',import.meta.url),'utf8')
test('administration tables reuse existing account and unit handlers and source guards',()=>{
 assert.match(s,/label="Register pengguna dan role" dataFirst/)
 assert.match(s,/label="Register unit kerja" dataFirst/)
 assert.match(s,/seq!==usersRequest.current/)
 assert.match(s,/seq!==roomsRequest.current/)
 assert.match(s,/usersState==='error'/)
 assert.match(s,/aureka_admin_list_users_v3/)
 assert.match(s,/aureka_admin_list_users_v2/)
 assert.match(s,/aureka_admin_list_user_profiles/)
 assert.match(s,/updateUser\(u, \{ role_id:/)
 assert.match(s,/deleteUser\(u\)/)
 assert.match(s,/toggleRoom\(r\)/)
 assert.match(s,/u.user_id === me\?\.user_id/)
})
