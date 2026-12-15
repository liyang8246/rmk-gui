import type { KeyAction } from '../rynk'
import { describe, expect, it } from 'vitest'
import { emptyFork } from '../stores/keyboard/slots'
import { DEFAULT_PROFILE, referencedProfileIds, tapHoldProfileId } from './morse-profiles'

function tapHold(id: number): KeyAction {
  return { TapHold: ['No', 'No', id] }
}

describe('morse Profile IDs', () => {
  it('keeps the default sentinel and Morse action slots out of the compiled IDs', () => {
    expect(tapHoldProfileId(tapHold(0))).toBe(0)
    expect(tapHoldProfileId(tapHold(DEFAULT_PROFILE))).toBeUndefined()
    expect(tapHoldProfileId({ Morse: 0 })).toBeUndefined()
  })

  it('collects distinct IDs from the loaded keymap and rule bindings', () => {
    expect(referencedProfileIds({
      keymap: [[[tapHold(3), { Morse: 0 }, tapHold(DEFAULT_PROFILE)]]],
      combos: [{ actions: [], output: tapHold(1), layer: undefined }],
      encoders: [[{ clockwise: tapHold(3), counter_clockwise: 'No' }]],
      forks: [{ ...emptyFork(), positive_output: tapHold(2) }],
    })).toEqual([1, 2, 3])
  })
})
