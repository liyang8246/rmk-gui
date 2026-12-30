import type { Combo, KeyAction } from '../rynk'
import { describe, expect, it } from 'vitest'
import { emptyFork, emptyMorse } from '../stores/keyboard/slots'
import { NO_MODIFIERS, sameKeyAction, sameTrigger } from './action-eq'
import { emptyComboSlot, emptyForkSlot, emptyMorseSlot, ruleSlots } from './rule-slots'

describe('rule slots', () => {
  it('matches tap-hold triggers by action, independently of timing', () => {
    const tap = { Key: { Hid: 'A' } } as const
    const hold = { Modifier: { ...NO_MODIFIERS, left_shift: true } }
    const key: KeyAction = { TapHold: [tap, hold, 0] }
    const other: KeyAction = { TapHold: [tap, hold, 1] }
    expect(sameKeyAction(key, other)).toBe(false)
    expect(sameTrigger(key, other)).toBe(true)
    expect(sameTrigger(key, { TapHold: [tap, { Key: { Hid: 'LShift' } }, 0] })).toBe(false)
  })

  it('shows the blank draft without consuming a keyboard slot', () => {
    const empty: Combo = { actions: [], output: 'No', layer: undefined }
    const rules = ruleSlots([empty, { ...empty, layer: 0 }, empty], 0, emptyComboSlot)
    expect(rules.firstFree).toBe(0)
    expect(rules.used).toBe(1)
    expect(rules.visible.map(({ slot, fresh }) => [slot, fresh])).toEqual([[0, true], [1, false]])
  })

  it('reserves an empty macro with pending text without counting it as saved', () => {
    const rules = ruleSlots([[], [], [1]], null, steps => !steps.length, slot => slot === 0)
    expect(rules.visible.map(entry => entry.slot)).toEqual([0, 2])
    expect(rules.firstFree).toBe(1)
    expect(rules.used).toBe(1)
  })

  it('keeps a fork configured before choosing its trigger', () => {
    const fork = emptyFork()
    fork.match_any.modifiers.left_shift = true
    const rules = ruleSlots([fork, emptyFork()], null, emptyForkSlot)
    expect(rules.visible[0]?.item).toBe(fork)
    expect(rules.firstFree).toBe(1)
  })

  it('preserves a custom morse profile when no patterns have been bound', () => {
    const morse = emptyMorse()
    morse.profile.enable_flow_tap = false
    expect(emptyMorseSlot(morse)).toBe(false)
    expect(emptyMorseSlot(emptyMorse())).toBe(true)
  })
})
