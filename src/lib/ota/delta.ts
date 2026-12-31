import type { DeltaBlock } from './plan'
import { plan } from './plan'

export type { DeltaBlock } from './plan'

export async function delta(base: Uint8Array, signed: Uint8Array, baseCrc: number): Promise<DeltaBlock[] | undefined> {
  try {
    if (typeof Worker === 'undefined') return await plan(base, signed, baseCrc)
    const worker = new Worker(new URL('./delta.worker.ts', import.meta.url), { type: 'module' })
    try {
      return await new Promise<DeltaBlock[] | undefined>((resolve) => {
        worker.onmessage = event => resolve(event.data)
        worker.onerror = () => resolve(undefined)
        worker.postMessage([base, signed, baseCrc])
      })
    }
    finally {
      worker.terminate()
    }
  }
  catch {
    return undefined
  }
}
