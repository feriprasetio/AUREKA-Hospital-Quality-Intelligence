/** Completed reads only. Scope is an opaque session identity, never a server authorization decision. */
export class SessionDatasetCache<T> {
  private entries = new WeakMap<object, {scope:string; values:Map<string,{expires:number; value:T}>}>()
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
  async read(client:object, scope:()=>Promise<string|null>, key:string, signal:AbortSignal, load:()=>Promise<T>):Promise<T> {
    const check = () => { if(signal.aborted) throw new Error('Permintaan dibatalkan.') }
    check()
    const session = await scope()
    check()
    if(!session) return load()
    let bucket = this.entries.get(client)
    if(!bucket || bucket.scope!==session) {
      bucket={scope:session,values:new Map()}
      this.entries.set(client,bucket)
    }
    for(const [k,v] of bucket.values) if(v.expires<=this.now()) bucket.values.delete(k)
    const cached=bucket.values.get(key)
    if(cached) return cached.value
    const generation=this.generation
    const value=await load()
    check()
    const current=await scope()
    check()
    if(current!==session) throw new Error('Sesi berubah. Muat ulang data sesuai akses terbaru.')
    // A completed pre-invalidation read must not repopulate the cache.
    if(this.generation===generation && this.entries.get(client)===bucket) {
      bucket.values.delete(key)
      bucket.values.set(key,{expires:this.now()+this.ttl,value})
      while(bucket.values.size>this.limit) {
        const oldest=bucket.values.keys().next()
        if(oldest.done) break
        bucket.values.delete(oldest.value)
      }
    }
    return value
  }
}
