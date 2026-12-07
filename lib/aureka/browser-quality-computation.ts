import {computeQualityResults,type QualityComputed,type QualityComputeRequest} from './quality-computation.ts'

/** One short-lived worker per scope: terminate on completion, navigation or deadline.
 * No worker-side auth, storage, network access to clinical data or writes.
 */
export async function computeQualityInWorker(request:QualityComputeRequest,signal:AbortSignal):Promise<QualityComputed>{
  const check=()=>{if(signal.aborted)throw Error('Perhitungan dibatalkan.')}
  check()
  if(typeof Worker==='undefined')return computeQualityResults(request)
  let worker:Worker
  try{worker=new Worker((process.env.NEXT_PUBLIC_BASE_PATH||'')+'/quality-worker/boot.js')}
  catch{return computeQualityResults(request)}
  return new Promise((resolve,reject)=>{
    let settled=false
    const cleanup=()=>{
      if(settled)return false
      settled=true
      signal.removeEventListener('abort',abort)
      worker.terminate()
      return true
    }
    const abort=()=>{if(cleanup())reject(Error('Perhitungan dibatalkan.'))}
    const fallback=()=>{
      if(!cleanup())return
      try{check();resolve(computeQualityResults(request))}catch(error){reject(error)}
    }
    worker.onmessage=event=>{
      const reply=event.data
      if(reply?.kind==='unavailable'){fallback();return}
      if(!cleanup())return
      try{
        check()
        if(reply?.kind!=='result')throw Error('Perhitungan indikator tidak dapat diselesaikan.')
        const result=reply.data as QualityComputed
        if(!Array.isArray(result?.operational)||result.operational.length!==request.profiles.length||!Array.isArray(result?.formal)||result.formal.length!==(request.formal?request.profiles.length:0))throw Error('Hasil worker tidak lengkap.')
        // Restore original profile identity for source lineage and detail dialogs.
        const bind=(rows:QualityComputed['operational'])=>rows.map((row,i)=>({...row,profile:request.profiles[i]}))
        resolve({operational:bind(result.operational),formal:bind(result.formal)})
      }catch(error){reject(error)}
    }
    worker.onerror=event=>{event.preventDefault();fallback()}
    worker.onmessageerror=fallback
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted){abort();return}
    try{worker.postMessage(request)}catch{fallback()}
  })
}
