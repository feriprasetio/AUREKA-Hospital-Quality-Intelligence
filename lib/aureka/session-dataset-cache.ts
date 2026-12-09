/** Completed and in-flight reads are isolated by the current session and scope.
 * A subscriber leaving does not abort other subscribers; the final subscriber
 * leaving aborts the underlying request. No authorization decision is cached.
 */
type Flight<T>={controller:AbortController;promise:Promise<T>;subscribers:number;settled:boolean}
type Bucket<T>={scope:string;values:Map<string,{expires:number;value:T}>;flights:Map<string,Flight<T>>}
export class SessionDatasetCache<T> {
  private entries = new WeakMap<object, Bucket<T>>()
  private generation = 0
  private readonly ttl:number
  private readonly limit:number
  private readonly now:()=>number
  constructor(ttl = 90_000, limit = 2, now = Date.now) {
    this.ttl=ttl
    this.limit=limit
    this.now=now
  }
  clear() {
    this.generation++
    this.entries = new WeakMap()
  }
  async read(client:object, scope:()=>Promise<string|null>, key:string, signal:AbortSignal, load:(sharedSignal:AbortSignal)=>Promise<T>):Promise<T> {
    const check = () => { if(signal.aborted) throw new Error('Permintaan dibatalkan.') }
    check()
    const session = await scope()
    check()
    if(!session) return load(signal)
    let bucket = this.entries.get(client)
    if(!bucket || bucket.scope!==session) {
      bucket={scope:session,values:new Map(),flights:new Map()}
      this.entries.set(client,bucket)
    }
    for(const [k,v] of bucket.values) if(v.expires<=this.now()) bucket.values.delete(k)
    const cached=bucket.values.get(key)
    if(cached) return cached.value
    const currentBucket=bucket
    let flight=bucket.flights.get(key)
    if(!flight||flight.controller.signal.aborted){
      const generation=this.generation
      const controller=new AbortController()
      // Start immediately so callers which invalidate a completed/pending read
      // retain the old generation semantics.
      const active:Flight<T>={controller,promise:undefined as unknown as Promise<T>,subscribers:0,settled:false}
      currentBucket.flights.set(key,active)
      active.promise=(async()=>{
        const value=await load(controller.signal)
        controller.signal.throwIfAborted()
        const current=await scope()
        if(current!==session)throw new Error('Sesi berubah. Muat ulang data sesuai akses terbaru.')
        if(this.generation===generation&&this.entries.get(client)===currentBucket&&!controller.signal.aborted){
          currentBucket.values.delete(key)
          currentBucket.values.set(key,{expires:this.now()+this.ttl,value})
          while(currentBucket.values.size>this.limit){
            const oldest=currentBucket.values.keys().next()
            if(oldest.done)break
            currentBucket.values.delete(oldest.value)
          }
        }
        return value
      })().finally(()=>{
        active.settled=true
        if(currentBucket.flights.get(key)===active)currentBucket.flights.delete(key)
      })
      flight=active
    }
    const active=flight
    active.subscribers++
    return new Promise<T>((resolve,reject)=>{
      let done=false
      const finish=()=>{
        if(done)return false
        done=true
        signal.removeEventListener('abort',abort)
        active.subscribers--
        if(!active.subscribers&&!active.settled)active.controller.abort()
        return true
      }
      const abort=()=>{if(finish())reject(new Error('Permintaan dibatalkan.'))}
      signal.addEventListener('abort',abort,{once:true})
      active.promise.then(value=>{if(finish())resolve(value)},error=>{if(finish())reject(error)})
      if(signal.aborted)abort()
    })
  }
}
