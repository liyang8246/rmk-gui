import type { Action, DeviceCapabilities, KeyAction } from '../rynk'
import { describe, expect, it } from 'vitest'
import { NO_MODIFIERS } from './keycode'
import { capLegend, pickerBindingLabel, pickerIcon, ruleLegend } from './legend'

const CAPS = { ble_enabled: true, num_ble_profiles: 3, dongle_profile: 3, is_split: false } as DeviceCapabilities

describe('capLegend', () => {
  it('uses the same HID icon for single and tap actions and marks only the tap', () => {
    const key = { Key: { Hid: 'RShift' } } as const
    const shift = { main: 'Shift', icon: 'rmk:key-shift', side: 'R', tint: 'mod' }
    expect(capLegend({ Single: key })).toEqual(shift)
    expect(capLegend({ Tap: key })).toEqual({ ...shift, tag: 'tap' })
  })

  it('spells out non-HID key legends', () => {
    expect(capLegend({ Single: { Key: { Consumer: 'BrightnessUp' } } }).main).toBe('Brightness Up')
    expect(capLegend({ Single: { Key: { SystemControl: 'PowerDown' } } }).main).toBe('Power Down')
  })

  it('names a User key from the device that gave it its meaning', () => {
    expect(capLegend({ Single: { User: 8 } }, CAPS)).toEqual({ main: 'Dongle', tint: 'wireless' })
    expect(capLegend({ Single: { User: 0 } }, CAPS)).toEqual({ main: 'BT 0', tint: 'wireless' })
  })

  it('keeps the bare id when the ladder cannot explain it', () => {
    // No caps to read, or an id past what this firmware does anything with —
    // either way the cap says what is stored rather than inventing a meaning.
    expect(capLegend({ Single: { User: 8 } }).main).toBe('User 8')
    expect(capLegend({ Single: { User: 42 } }, CAPS).main).toBe('User 42')
  })

  it('tints every User key as a transport key, named or not', () => {
    // They change how the board reaches a host, which is what the blue means.
    expect(capLegend({ Single: { User: 42 } }, CAPS).tint).toBe('wireless')
  })

  it('marks what a sticky key holds', () => {
    expect(capLegend({ Sticky: [{ LayerOn: 1 }, 255] })).toEqual({ main: 'OSL 1', tint: 'layer' })
    expect(capLegend({ Sticky: [{ Modifier: { ...NO_MODIFIERS, left_ctrl: true } }, 255] })).toEqual({ main: 'OSM', tag: 'LC', tint: 'mod' })
    expect(capLegend({ Sticky: [{ Key: { Hid: 'Tab' } }, 0] })).toEqual({ main: 'SK', tag: 'Tab', tint: 'mod' })
  })

  it('keeps the Morse slot identity and distinguishes hold from a modifier chord', () => {
    expect(capLegend({ Morse: 0 }).main).toBe('Morse 0')
    expect(capLegend({ TapHold: [{ Key: { Hid: 'J' } }, { Key: { Hid: 'RAlt' } }, 255] }).tag)
      .toBe('Hold RAlt')
    expect(capLegend({ Single: { KeyWithModifier: ['J', { ...NO_MODIFIERS, left_ctrl: true, left_alt: true, left_shift: true }] } }).tag)
      .toBe('+ LCSA')
  })

  it.each([['LShift', 'L'], ['RShift', 'R'], ['LCtrl', 'L'], ['RAlt', 'R']] as const)(
    'keeps the side of a tapped %s separate from the hold action',
    (code, side) => {
      const action = { TapHold: [{ Key: { Hid: code } }, { Key: { Hid: 'K' } }, 0] } satisfies KeyAction
      expect(capLegend(action)).toMatchObject({ side, tag: 'Hold K' })
      expect(ruleLegend(action)).toMatchObject({ side, detail: 'Hold K' })
      expect(pickerBindingLabel(action)).toBe(`${side === 'L' ? 'Left' : 'Right'} ${code.slice(1)} · Hold K`)
    },
  )

  it('preserves layer modifiers and both sides of a modified tap-hold', () => {
    const mods = { ...NO_MODIFIERS, left_shift: true, left_gui: true }
    const layer: Action = { LayerOnWithModifier: [1, mods] }
    const chord: Action = { KeyWithModifier: ['A', mods] }
    expect(capLegend({ Single: layer }).tag).toBe('+ LSG')
    expect(capLegend({ Tap: chord }).tag).toContain('LSG')
    expect(capLegend({ TapHold: [chord, layer, 255] }).tag).toContain('LSG · Hold MO 1 + LSG')
  })

  it('keeps the modifier count when both hands overflow the legend', () => {
    const all = {
      left_ctrl: true,
      left_alt: true,
      left_shift: true,
      left_gui: true,
      right_ctrl: true,
      right_alt: true,
      right_shift: true,
      right_gui: true,
    }
    expect(capLegend({ Single: { KeyWithModifier: ['U', all] } }).tag).toBe('+ 8 mods')
  })

  it('passes the device through a tap-hold to both halves', () => {
    const legend = capLegend({ TapHold: [{ Key: { Hid: 'A' } }, { User: 8 }, 200] }, CAPS)
    expect(legend).toEqual({ main: 'A', tag: 'Hold Dongle', tint: 'wireless' })
  })
})

it('keeps the binding qualifier visible in rule picker headers', () => {
  expect(pickerBindingLabel({ Single: { Key: { Hid: 'LGui' } } })).toBe('Left GUI')
  expect(pickerBindingLabel({ Single: { Key: { Hid: 'RShift' } } })).toBe('Right Shift')
  expect(pickerBindingLabel({ Single: { Key: { Hid: 'Escape' } } })).toBe('Escape')
  expect(pickerBindingLabel({ TapHold: [{ Key: { Hid: 'J' } }, { Key: { Hid: 'RAlt' } }, 0] })).toBe('J · Hold Right Alt')
  expect(pickerBindingLabel({ TapHold: [{ Key: { Hid: 'Backspace' } }, { User: 8 }, 0] }, CAPS)).toBe('Backspace · Hold Dongle')
})

it('uses the tap face for picker icons without displaying a hold target', () => {
  const enter = { Key: { Hid: 'Enter' } } as const
  const cases: KeyAction[] = [
    'Transparent',
    'No',
    { Single: enter },
    { Tap: enter },
    { Single: { KeyWithModifier: ['Left', NO_MODIFIERS] } },
    { TapHold: [enter, 'No', 0] },
    { TapHold: ['No', enter, 0] },
    { Single: { Key: { Consumer: 'BrightnessUp' } } },
    { Morse: 1 },
  ]
  for (const action of cases) expect(pickerIcon(action)).toBe(capLegend(action).icon)
})
