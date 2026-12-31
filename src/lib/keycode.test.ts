import { describe, expect, it } from 'vitest'
import { actionLabel, hidLabel, hidLegend, keyActionLabel, keyActionText, modifierLabel, NO_MODIFIERS } from './keycode'

describe('hidLabel', () => {
  it('prints the glyph where the variant name reads badly', () => {
    expect(hidLabel('Kc1')).toBe('1')
    expect(hidLabel('Minus')).toBe('-')
    expect(hidLabel('Left')).toBe('←')
    expect(hidLabel('MediaPlayPause')).toBe('Play')
  })

  it('falls back to the name rynk generated', () => {
    expect(hidLabel('A')).toBe('A')
    expect(hidLabel('F5')).toBe('F5')
    expect(hidLabel('Help')).toBe('Help')
  })
})

describe('hidLegend', () => {
  it('qualifies the keypad, which shares its glyphs with the main block', () => {
    expect(hidLegend('Kp7')).toEqual({ label: '7', qualifier: 'num' })
    expect(hidLegend('Kc7')).toEqual({ label: '7', qualifier: undefined })
  })

  it('separates the keyboard page from the consumer page', () => {
    expect(hidLegend('KbMute')).toEqual({ label: 'Mute', qualifier: 'kbd' })
    expect(hidLegend('AudioMute')).toEqual({ label: 'Mute', qualifier: undefined })
  })

  it('names the international and language blocks by their number', () => {
    expect(hidLegend('International2')).toEqual({ label: 'Intl 2', qualifier: 'intl' })
    expect(hidLegend('Language3')).toEqual({ label: 'Lang 3', qualifier: 'intl' })
  })

  it('puts the side of a modifier in the qualifier, not the label', () => {
    expect(hidLegend('LCtrl')).toEqual({ label: 'Ctrl', qualifier: 'left' })
    expect(hidLegend('RCtrl')).toEqual({ label: 'Ctrl', qualifier: 'right' })
  })
})

describe('actionLabel', () => {
  it('names layer actions the way keymaps do', () => {
    expect(actionLabel({ LayerOn: 2 })).toBe('MO 2')
    expect(actionLabel({ LayerToggle: 1 })).toBe('TG 1')
    expect(actionLabel({ TriggerMacro: 4 })).toBe('Macro 4')
  })

  it('spells out a modified key', () => {
    const mods = { ...NO_MODIFIERS, left_ctrl: true, left_shift: true }
    expect(actionLabel({ KeyWithModifier: ['Escape', mods] })).toBe('LC+LS+Esc')
    expect(modifierLabel(NO_MODIFIERS)).toBe('none')
  })
})

describe('keyActionLabel', () => {
  it('keeps consumer and system keys on their own usage pages', () => {
    expect(keyActionLabel({ Single: { Key: { Consumer: 'BrightnessUp' } } })).toEqual({ main: 'BrightnessUp' })
    expect(keyActionLabel({ Single: { Key: { SystemControl: 'PowerDown' } } })).toEqual({ main: 'PowerDown' })
  })

  it('puts the hold action on the second line', () => {
    expect(keyActionLabel({ TapHold: [{ Key: { Hid: 'A' } }, { LayerOn: 1 }, 200] }))
      .toEqual({ main: 'A', sub: 'MO 1' })
    expect(keyActionText({ TapHold: [{ Key: { Hid: 'A' } }, { LayerOn: 1 }, 200] })).toBe('A / MO 1')
  })

  it('distinguishes modifier sides and numeric keypad values in flat labels', () => {
    expect(keyActionText({ TapHold: [{ Key: { Hid: 'LShift' } }, { Key: { Hid: 'RAlt' } }, 0] })).toBe('Left Shift / Right Alt')
    expect(keyActionText({ Single: { Key: { Hid: 'Kp1' } } })).not.toBe(keyActionText({ Single: { Key: { Hid: 'Kc1' } } }))
  })

  it('uses full names for icons and keeps chord labels in picker order', () => {
    const mods = { ...NO_MODIFIERS, left_ctrl: true, left_alt: true, left_shift: true, right_gui: true }
    expect(keyActionText({ Single: { KeyWithModifier: ['Backspace', mods] } }))
      .toBe('Left Ctrl + Left Shift + Left Alt + Right GUI + Backspace')
    expect(keyActionText({ TapHold: [{ Key: { Hid: 'KpEnter' } }, { Key: { Hid: 'Left' } }, 0] }))
      .toBe('Keypad Enter / Left arrow')
  })

  it('names sticky keys the way keymaps do', () => {
    const ctrl = { Modifier: { ...NO_MODIFIERS, left_ctrl: true } }
    expect(keyActionLabel({ Sticky: [{ LayerOn: 3 }, 255] })).toEqual({ main: 'OSL 3' })
    expect(keyActionLabel({ Sticky: [ctrl, 255] })).toEqual({ main: 'OSM LC' })
    expect(keyActionLabel({ Sticky: [{ Key: { Hid: 'Tab' } }, 0] })).toEqual({ main: 'SK Tab' })
    expect(keyActionText({ Sticky: [ctrl, 255] })).toBe('Sticky Left Ctrl')
    expect(keyActionText({ Sticky: [{ LayerOn: 3 }, 255] })).toBe('OSL 3')
  })

  it('marks the empty slots apart', () => {
    expect(keyActionLabel('No')).toEqual({ main: '✕' })
    expect(keyActionLabel('Transparent')).toEqual({ main: '▽' })
    expect(keyActionLabel({ Morse: 2 })).toEqual({ main: 'Morse 2', sub: 'morse' })
  })
})
