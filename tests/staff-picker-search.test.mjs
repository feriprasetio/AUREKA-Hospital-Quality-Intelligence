import test from 'node:test'
import assert from 'node:assert/strict'
import {matchStaffPicker,normalizeStaffSearch} from '../lib/aureka/staff-picker-search.ts'
import {readFileSync} from 'node:fs'
const row=(display_name,employee_code='X',source_unit='Unit')=>({display_name,employee_code,source_unit,profession_group:'Perawat',position_title:'',staff_group:''})
test('name search tolerates title punctuation, case and multiple tokens',()=>{
 const rows=[row('Ns. Yenny Apriyani, S.Kep.'),row('Apt. Martini, S.Si.'),row('Asmi Martini, S.Tr.Kes.')]
 assert.equal(matchStaffPicker(rows,'YENNY apriyani')[0],rows[0])
 assert.equal(matchStaffPicker(rows,'ns. yenny')[0],rows[0])
 assert.equal(matchStaffPicker(rows,'martini').length,2)
 assert.equal(matchStaffPicker(rows,'nobody').length,0)
 assert.equal(normalizeStaffSearch('Ns.Yenny'),'ns yenny')
})
test('picker stays on scoped available identities and supports keyboard selection',()=>{
 const ws=readFileSync(new URL('../components/StaffTeamWorkspace.tsx',import.meta.url),'utf8')
 const picker=readFileSync(new URL('../components/StaffDirectoryPicker.tsx',import.meta.url),'utf8')
 assert.match(ws,/candidates=\{availableToChoose\}/)
 assert.match(ws,/const staff = availableToChoose.find/)
 assert.match(picker,/role="combobox"/)
 assert.match(picker,/ArrowDown/)
 assert.match(picker,/role="listbox"/)
})
