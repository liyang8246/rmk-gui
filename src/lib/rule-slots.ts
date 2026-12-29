import type { Combo, Fork, Morse } from '../rynk'
import { ALL_LAYERS } from '../stores/keyboard/slots'

export function emptyComboSlot(combo: Combo) {
  return !combo.actions.length && combo.output === 'No' && combo.layer === undefined
}

export function emptyForkSlot(fork: Fork) {
  return fork.trigger === 'No' && fork.positive_output === 'No' && fork.negative_output === 'No'
    && !fork.bindable && fork.layers === ALL_LAYERS && !Object.values(fork.kept_modifiers).some(Boolean)
    && [fork.match_any, fork.match_none].every(state =>
      Object.values(state).every(flags => !Object.values(flags).some(Boolean)))
}

export function emptyMorseSlot(morse: Morse) {
  return !morse.actions.length && Object.values(morse.profile).every(value => value === undefined || value === null)
}

export function ruleSlots<T>(items: readonly T[], draft: number | null, empty: (item: T) => boolean, pending?: (slot: number) => boolean) {
  const slots = items.map((item, slot) => ({ slot, item, fresh: empty(item) }))
  return {
    visible: slots.filter(entry => !entry.fresh || entry.slot === draft || pending?.(entry.slot)),
    used: slots.filter(entry => !entry.fresh).length,
    firstFree: slots.findIndex(entry => entry.fresh && !pending?.(entry.slot)),
  }
}
