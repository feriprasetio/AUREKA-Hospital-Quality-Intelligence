export type PermissionCell = {role_code:string;permission:string;granted:boolean}
/** Missing, malformed, or duplicate cells are unknown, not an explicit denial. */
export function permissionCellStates(matrix:readonly PermissionCell[]){
 const result=new Map<string,boolean|null>()
 for(const c of matrix){
  if(!c||typeof c.role_code!=='string'||typeof c.permission!=='string')continue
  const key=c.role_code+'|'+c.permission
  result.set(key,result.has(key)||typeof c.granted!=='boolean'?null:c.granted)
 }
 return result
}
export function permissionChangeAllowed(canEdit:boolean,role:string,permission:string,current:boolean|null|undefined,next:boolean){
 return canEdit&&typeof current==='boolean'&&current!==next&&!(role==='ADMIN'&&permission==='regulation.approve')
}
