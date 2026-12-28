import type { HidKeyCode } from '../rynk'

/// Names and wire bytes, resolvable both ways. Macros address a key by its
/// byte; everything else in the app addresses it by name.
export interface HidTable {
  byValue: (value: number) => HidKeyCode | undefined
  byCode: (code: HidKeyCode) => number | undefined
}

export const EMPTY_HID_TABLE: HidTable = { byValue: () => undefined, byCode: () => undefined }

/// `names` and `values` come out of the wasm core index-for-index.
export function hidTable(names: readonly HidKeyCode[], values: Uint8Array): HidTable {
  const byValue: (HidKeyCode | undefined)[] = Array.from({ length: 256 })
  const byCode = new Map<HidKeyCode, number>()
  for (let i = 0; i < names.length; i++) {
    const value = values[i]
    if (value === undefined) continue
    const code = names[i]!
    byValue[value] = code
    byCode.set(code, value)
  }
  return { byValue: v => byValue[v], byCode: c => byCode.get(c) }
}
