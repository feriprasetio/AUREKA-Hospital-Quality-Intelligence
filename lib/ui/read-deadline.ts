/** Read-only request boundary. Never use this for a write, import or commit. */
export class ReadDeadlineError extends Error {
  constructor(){super('Pembacaan data melebihi batas waktu. Periksa koneksi atau pilih cakupan lebih kecil, lalu coba lagi.');this.name='ReadDeadlineError'}
}

export async function readWithDeadline<T>(read:(signal:AbortSignal)=>PromiseLike<T>, parent?:AbortSignal, ms=45_000):Promise<T>{
  if(!Number.isFinite(ms)||ms<=0)throw new RangeError('Invalid read deadline')
  if(parent?.aborted)throw new Error('Pembacaan dibatalkan.')
  const controller=new AbortController()
  let timer:ReturnType<typeof setTimeout>|undefined
  let onAbort:(()=>void)|undefined
  try{
    const boundary=new Promise<never>((_,reject)=>{
      onAbort=()=>{reject(new Error('Pembacaan dibatalkan.'));controller.abort()}
      parent?.addEventListener('abort',onAbort,{once:true})
      timer=setTimeout(()=>{reject(new ReadDeadlineError());controller.abort()},ms)
    })
    return await Promise.race([boundary,Promise.resolve().then(()=>read(controller.signal))])
  }finally{
    if(timer!==undefined)clearTimeout(timer)
    if(onAbort)parent?.removeEventListener('abort',onAbort)
    controller.abort()
  }
}

/** Keep the deadline active until the response body has been consumed. */
export function readJsonWithDeadline<T>(read:(signal:AbortSignal)=>Promise<Response>,parent?:AbortSignal,ms=45_000):Promise<T>{
  return readWithDeadline(async signal=>{
    const response=await read(signal)
    if(!response.ok)throw new Error('Layanan data belum tersedia.')
    return await response.json() as T
  },parent,ms)
}
