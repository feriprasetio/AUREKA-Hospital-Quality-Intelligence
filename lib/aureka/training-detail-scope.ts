const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0
// Participants and certificates are read as one authorization-bound snapshot.
export function validateTrainingDetail(eventId:string,participants:unknown,certificates:unknown):boolean{
 if(!id(eventId)||!Array.isArray(participants)||!Array.isArray(certificates))return false
 const ids=new Set<string>(),certIds=new Set<string>(),issued=new Set<string>()
 for(const p of participants){if(!record(p)||!id(p.id)||p.event_id!==eventId||ids.has(p.id))return false;ids.add(p.id)}
 // A revoked/cancelled participant can be absent from the visible participant set.
 // Never use the certificate for any other participant; only a visible matching participant can open it.
 for(const c of certificates){
  if(!record(c)||!id(c.id)||!id(c.participant_id)||c.event_id!==eventId||certIds.has(c.id)||issued.has(c.participant_id)||c.revoked_at!==null)return false
  certIds.add(c.id);issued.add(c.participant_id)
 }
 return true
}
export function matchesTrainingSnapshot(snapshot:unknown,eventId:string,participantId:string):boolean{
 if(!record(snapshot)||snapshot.kind!=='in_house_training'||!record(snapshot.layout)||!record(snapshot.data))return false
 if(!record(snapshot.data.event)||!record(snapshot.data.participant))return false
 return snapshot.event_id===eventId&&snapshot.participant_id===participantId&&snapshot.data.event.id===eventId&&snapshot.data.participant.id===participantId&&snapshot.data.participant.event_id===eventId
}

export function matchesOrientationSnapshot(snapshot:unknown,eventId:string,participantId:string):boolean{
 if(!record(snapshot)||snapshot.kind!=='student_orientation'||!record(snapshot.layout)||!record(snapshot.data)||!record(snapshot.data.saved))return false
 return snapshot.event_id===eventId&&snapshot.participant_id===participantId&&snapshot.data.saved.id===participantId&&snapshot.data.saved.event_id===eventId&&typeof snapshot.data.name==='string'
}
