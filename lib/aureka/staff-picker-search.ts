type StaffSearchRow={display_name:string;employee_code:string;profession_group:string;position_title:string;source_unit:string;staff_group:string}
export const normalizeStaffSearch=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function matchStaffPicker<T extends StaffSearchRow>(rows:readonly T[],query:string):T[]{
 const words=normalizeStaffSearch(query).split(' ').filter(Boolean)
 const ranked=rows.map(row=>({row,name:normalizeStaffSearch(row.display_name),other:normalizeStaffSearch([row.employee_code,row.profession_group,row.position_title,row.source_unit,row.staff_group].join(' '))})).filter(x=>words.every(w=>(x.name+' '+x.other).includes(w)))
 const q=words.join(' ')
 return ranked.sort((a,b)=>Number(b.name.includes(q))-Number(a.name.includes(q))||Number(b.name.startsWith(q))-Number(a.name.startsWith(q))||a.row.display_name.localeCompare(b.row.display_name,'id')).map(x=>x.row)
}
