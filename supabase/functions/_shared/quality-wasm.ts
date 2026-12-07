import { qualityWasmBase64 } from './quality-wasm.generated.ts'

type QualityWasm = {
  memory: WebAssembly.Memory
  alloc_f64: (length: number) => number
  free_f64: (pointer: number, length: number) => void
  sum_f64: (pointer: number, length: number) => number
  rollup_spm: (pointer: number, length: number) => number
}

let instance: Promise<QualityWasm | null> | undefined
function loadQualityWasm() {
  return instance ??= (async () => {
    try {
      const bytes = Uint8Array.from(atob(qualityWasmBase64), character => character.charCodeAt(0))
      const { instance } = await WebAssembly.instantiate(bytes)
      const exports = instance.exports as unknown as QualityWasm
      if (!(exports.memory instanceof WebAssembly.Memory) || typeof exports.alloc_f64 !== 'function' ||
        typeof exports.free_f64 !== 'function' || typeof exports.sum_f64 !== 'function' ||
        typeof exports.rollup_spm !== 'function') return null
      return exports
    } catch {
      return null
    }
  })()
}

function withValues<T>(wasm: QualityWasm, values: ArrayLike<number>, use: (pointer: number, view: Float64Array) => T): T | null {
  let pointer = 0
  try {
    pointer = wasm.alloc_f64(values.length)
    if (!pointer) return null
    const view = new Float64Array(wasm.memory.buffer, pointer, values.length)
    view.set(values)
    return use(pointer, view)
  } catch {
    return null
  } finally {
    if (pointer) wasm.free_f64(pointer, values.length)
  }
}

export async function loadEdgeObservationSum() {
  const wasm = await loadQualityWasm()
  if (!wasm) return undefined
  return (values: readonly number[]) => {
    const computed = values.length >= 2048 && values.length <= 1_000_000
      ? withValues(wasm, values, pointer => wasm.sum_f64(pointer, values.length))
      : null
    return computed ?? values.reduce((total, value) => total + value, 0)
  }
}

export async function loadEdgeSpmRollup() {
  const wasm = await loadQualityWasm()
  if (!wasm) return undefined
  return (values: Float64Array) => withValues(wasm, values, (pointer, view) =>
    wasm.rollup_spm(pointer, values.length) === 1 ? view.slice(0, 72) : null,
  )
}
