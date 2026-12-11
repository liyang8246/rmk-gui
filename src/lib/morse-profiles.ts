import type { KeyAction } from '../rynk'
import type { KeyboardConfig } from '../stores'

export const DEFAULT_PROFILE = 0xFF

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
