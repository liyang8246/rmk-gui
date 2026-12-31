import type { DeviceCapabilities, HidKeyCode } from '../rynk'
import { describe, expect, it } from 'vitest'
import { NO_MODIFIERS } from './action-eq'
import { actionCatalog, asAction } from './keycatalog'
import { basicExtras, indexPicker, pickerGroups, pickerLabel, slotKeys } from './picker-groups'

/// A stand-in for the firmware table: one code from each family the groups match.
const HID = [
  'A',
  'Kc1',
  'Minus',
  'Enter',
  'F13',
  'Home',
  'Kp7',
  'LShift',
  'KbVolumeUp',
  'MouseBtn1',
  'MouseBtn8',
  'WwwHome',
  'Execute',
  'KbPower',
] satisfies HidKeyCode[]

const CAPS = {
  num_layers: 2,
  max_morses: 4,
  max_macros: 32,
  macro_space_size: 256,
  macros_writable: true,
  lighting_enabled: true,
} as DeviceCapabilities

describe('actionCatalog', () => {
  it('keeps the search text visible on icon keys and disambiguates matching keyboard and media actions', () => {
    const groups = pickerGroups(actionCatalog(CAPS, ['Backspace', 'LCtrl', 'AudioVolUp', 'KbVolumeUp']))
    const search = indexPicker(groups)
    const labels = (query: string) => search(query)
      .flatMap(group => group.entries.map(entry => pickerLabel(entry, query)))
    expect(labels('backspace')).toEqual(['Backspace'])
    expect(labels('left ctrl')).toEqual(['Left Ctrl', 'Sticky Left Ctrl'])
    expect(labels('volume')).toEqual(['Volume Up', 'Keyboard Volume Up'])
    expect(labels('bksp')).toEqual(['Bksp'])
    expect(labels('bksp backspace')).toEqual([])
  })

  it('names the Record command and keeps its wire name searchable', () => {
    const groups = pickerGroups(actionCatalog(CAPS, ['MediaSelect']))
    const search = indexPicker(groups)
    for (const term of ['record', 'mediaselect']) {
      const entry = search(term)[0]!.entries[0]!
      expect(entry.id).toBe('MediaSelect')
      expect(entry.title).toBe('Record')
      expect(pickerLabel(entry, term)).toBe('Record')
    }
  })

  it('names every group distinctly', () => {
    const names = actionCatalog(CAPS, HID).map(g => g.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('gives every entry in a group a distinct id', () => {
    // Labels are not distinct — `Backslash` and `NonusBackslash` both print `\`
    // — and the picker keys its grid on the id.
    for (const group of actionCatalog(CAPS, HID)) {
      const ids = group.entries.map(e => e.id)
      expect(new Set(ids).size, `${group.name} has duplicate ids`).toBe(ids.length)
    }
  })

  it('drops what the firmware left out', () => {
    const bare = actionCatalog({ ...CAPS, max_morses: 0, max_macros: 0, lighting_enabled: false }, HID)
    expect(bare.map(g => g.name)).not.toContain('Light')
    const advanced = bare.find(g => g.name === 'Advanced')!.entries.map(e => e.id)
    expect(advanced.some(id => id.startsWith('Morse'))).toBe(false)
    expect(advanced.some(id => id.startsWith('Macro'))).toBe(false)
    // The one-shots and special behaviours need no capability.
    expect(advanced).toContain('OSM LCtrl')
  })

  it('only exposes populated read-only macros and preserves their slot numbers', () => {
    const caps = { ...CAPS, macros_writable: false, max_macros: 3 }
    const entries = actionCatalog(caps, HID, 0, [[], [{ Char: 65 }], []]).flatMap(g => g.entries)
    expect(entries.filter(e => e.id.startsWith('Macro ')).map(e => e.action)).toEqual([{ Single: { TriggerMacro: 1 } }])
  })

  it('offers one Morse reference per live slot, not per capacity slot', () => {
    const advanced = actionCatalog(CAPS, HID, 2).find(g => g.name === 'Advanced')!
    const morses = advanced.entries.filter(e => e.id.startsWith('Morse'))
    expect(morses.map(e => e.action)).toEqual([{ Morse: 0 }, { Morse: 1 }])
  })

  it('offers tri-layer actions only when their fixed layer exists', () => {
    const tri = (num_layers: number) => actionCatalog({ ...CAPS, num_layers }, HID)
      .flatMap(g => g.entries)
      .filter(entry => entry.id.startsWith('Tri'))
      .map(entry => entry.id)
    expect(tri(1)).toEqual([])
    expect(tri(2)).toEqual(['TriLower'])
    expect(tri(3)).toEqual(['TriLower', 'TriUpper'])
  })

  it('binds OSM and OSL as sticky keys on the default profile', () => {
    const entries = actionCatalog(CAPS, HID).flatMap(g => g.entries)
    expect(entries.find(e => e.id === 'OSL 1')?.action).toEqual({ Sticky: [{ LayerOn: 1 }, 255] })
    expect(entries.find(e => e.id === 'OSM LCtrl')?.action).toEqual({ Sticky: [{ Modifier: { ...NO_MODIFIERS, left_ctrl: true } }, 255] })
  })

  it('offers one layer action per layer', () => {
    const layer = actionCatalog(CAPS, HID).find(g => g.name === 'Layer')!
    expect(layer.entries.filter(e => e.label.startsWith('MO '))).toHaveLength(2)
  })

  it('reuses the search index without mixing layer numbers or keypad sections', () => {
    const groups = actionCatalog({ ...CAPS, num_layers: 11 }, ['Kp7', 'KpEqualAs400', 'NonusBackslash'])
    const search = indexPicker(pickerGroups(groups))
    const ids = (query: string) => search(query).flatMap(group => group.entries.map(entry => entry.id))
    expect(ids('mo 1')).toEqual(['MO 1'])
    expect(ids('mo 10')).toEqual(['MO 10'])
    expect(ids('numpad')).toEqual(['Kp7'])
    expect(ids('compatibility')).toEqual(['KpEqualAs400'])
    expect(ids('non-us')).toEqual(['NonusBackslash'])
    expect(ids('mo 1')).toEqual(['MO 1'])
  })

  it('lays the nine groups out in one order', () => {
    const names = actionCatalog(CAPS, ['A', 'KbVolumeUp', 'MouseBtn1', 'WwwHome', 'Execute']).map(g => g.name)
    expect(names).toEqual(['Basic', 'Media', 'Mouse', 'System', 'Layer', 'Advanced', 'Control', 'Light', 'Other'])
  })

  it('keeps the whole keyboard page in Basic, clearing included', () => {
    const basic = actionCatalog(CAPS, ['A', 'Kc1', 'Minus', 'Enter', 'F13', 'Home', 'Kp7', 'LShift'])
      .find(g => g.name === 'Basic')!
      .entries
      .map(e => e.id)
    expect(basic.slice(0, 2)).toEqual(['no', 'transparent'])
    for (const code of ['A', 'Kc1', 'Minus', 'Enter', 'F13', 'Home', 'Kp7', 'LShift'])
      expect(basic, code).toContain(code)
  })

  it('does not let a family regex overreach', () => {
    const groups = actionCatalog(CAPS, ['NumLock', 'SystemPower', 'SystemRequest'])
    const basic = groups.find(g => g.name === 'Basic')!.entries.map(e => e.id)
    const system = groups.find(g => g.name === 'System')!.entries.map(e => e.id)
    // NumLock lives with the keypad it locks; SysRq is a keyboard key, not a
    // way to control the computer.
    expect(basic).toContain('NumLock')
    expect(system).toContain('SystemPower')
    expect(system).not.toContain('SystemRequest')
  })

  it('matches families by name, so a new one needs no edit', () => {
    // MouseBtn6..8 exist in the firmware table but were never hand-listed.
    const mouse = actionCatalog(CAPS, ['MouseBtn1', 'MouseBtn8', 'MouseWheelUp'])
      .find(g => g.name === 'Mouse')!
    expect(mouse.entries.map(e => e.id)).toEqual(['MouseBtn1', 'MouseBtn8', 'MouseWheelUp'])
  })

  it('carries a keycode no group claims through to Other', () => {
    const other = actionCatalog(CAPS, ['A', 'Kp7', 'KbPower', 'Execute'])
      .find(g => g.name === 'Other')
    expect(other?.entries.map(e => e.id)).toEqual(['KbPower', 'Execute'])
  })

  it('keeps the error codes off the board', () => {
    const groups = actionCatalog(CAPS, ['No', 'ErrorRollover', 'PostFail', 'ErrorUndefined'])
    expect(groups.find(g => g.name === 'Other')).toBeUndefined()
  })

  it('offers the wireless keys as `User` actions on a BLE board', () => {
    // Binding these is the only way to reach a dongle: the protocol refuses the
    // dongle bond slot, so the keyboard's own key has to drive the pairing.
    const wireless = actionCatalog({ ...CAPS, ble_enabled: true, num_ble_profiles: 3, dongle_profile: 3 }, HID)
      .find(g => g.name === 'Wireless')!
    expect(wireless.entries.find(e => e.label === 'Dongle')?.action).toEqual({ Single: { User: 8 } })
    expect(wireless.entries.map(e => e.id)).toContain('User 0')
  })

  it('leaves the wireless group out without BLE', () => {
    expect(actionCatalog(CAPS, HID).map(g => g.name)).not.toContain('Wireless')
  })
})

describe('asAction', () => {
  it('unwraps what a tap-hold can hold, and refuses the rest', () => {
    expect(asAction({ Single: { LayerOn: 1 } })).toEqual({ LayerOn: 1 })
    expect(asAction('No')).toBe('No')
    expect(asAction({ Morse: 0 })).toBeNull()
    expect(asAction({ Sticky: [{ LayerOn: 1 }, 255] })).toBeNull()
    expect(asAction('Transparent')).toBeNull()
  })
})

describe('desktop picker groups', () => {
  it('keeps the physical F row separate from supplemental function keys', () => {
    const groups = pickerGroups(actionCatalog(CAPS, ['A', 'F1', 'F12', 'F13', 'F24', 'Language1']))
    const extras = basicExtras(groups)
    expect(extras.find(group => group.name === 'Function keys')?.entries.map(e => e.id))
      .toEqual(['F13', 'F24'])
    expect(extras.flatMap(group => group.entries.map(e => e.id))).not.toContain('F12')
  })

  it('keeps ordinary keys in Hold alongside the preferred modifiers and layers', () => {
    const groups = pickerGroups(actionCatalog(CAPS, ['A', 'F13', 'LShift', 'RAlt']))
    const hold = slotKeys(groups, true)
    expect(hold.slice(0, 2).map(group => group.name)).toEqual(['Modifiers', 'Momentary layers'])
    const ids = hold.flatMap(group => group.entries.map(e => e.id))
    expect(ids).toEqual(expect.arrayContaining(['A', 'F13', 'LShift', 'RAlt', 'MO 1', 'LOFF 1']))
    expect(new Set(ids).size).toBe(ids.length)
  })
})
