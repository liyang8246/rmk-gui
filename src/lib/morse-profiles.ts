import type { KeyAction } from '../rynk'
import type { KeyboardConfig, KeyboardDevice } from '../stores'

export const DEFAULT_PROFILE = 0xFF

function profileStorageKey(device: KeyboardDevice, imported: boolean): string | undefined {
  const { vendor_id, product_id, serial_number, rmk_version } = device.info
  // Anonymous boards may share warnings, but must never inherit another board's verified IDs.
  if (!imported && (!serial_number.trim() || serial_number === 'rynk:RMK')) return
  return `rmk-tap-hold-profiles:${imported ? 'imported:' : ''}${JSON.stringify([
    vendor_id,
    product_id,
    serial_number,
    rmk_version.major,
    rmk_version.minor,
    rmk_version.patch,
    device.version.major,
    device.version.minor,
  ])}`
}

export function loadTapHoldProfileIds(device: KeyboardDevice, imported = false): number[] {
  const key = profileStorageKey(device, imported)
  if (!key || typeof window === 'undefined') return []
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < DEFAULT_PROFILE)
  }
  catch {
    return []
  }
}

export function saveTapHoldProfileIds(device: KeyboardDevice, ids: number[], imported = false): void {
  const key = profileStorageKey(device, imported)
  if (!key || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(ids))
  }
  catch {
    // The connected keyboard can still use the in-memory list.
  }
}

export function tapHoldProfileId(action: KeyAction | undefined): number | undefined {
  if (action && typeof action === 'object' && 'TapHold' in action) {
    const id = action.TapHold[2]
    if (id !== DEFAULT_PROFILE) return id
  }
}

export function referencedProfileIds(config: Pick<KeyboardConfig, 'keymap' | 'combos' | 'encoders' | 'forks'> | null): number[] {
  if (!config) return []
  const ids = new Set<number>()
  function add(action: KeyAction) {
    const id = tapHoldProfileId(action)
    if (id !== undefined) ids.add(id)
  }

  for (const layer of config.keymap) {
    for (const row of layer) row.forEach(add)
  }

  for (const combo of config.combos) {
    combo.actions.forEach(add)
    add(combo.output)
  }

  for (const layer of config.encoders) {
    for (const encoder of layer) {
      add(encoder.clockwise)
      add(encoder.counter_clockwise)
    }
  }

  for (const fork of config.forks) {
    add(fork.trigger)
    add(fork.positive_output)
    add(fork.negative_output)
  }

  return [...ids].sort((a, b) => a - b)
}
