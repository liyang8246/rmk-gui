import type { Action, DeviceCapabilities, HidKeyCode, KeyAction, KeyboardAction, LightAction, MacroOp } from '../rynk'
import { sticky } from './action-eq'
import { hidLegend, hidName, humanize, MOD_FLAGS, NO_MODIFIERS } from './keycode'
import { wirelessKeys } from './wireless-keys'

export interface CatalogEntry {
  // Use the ID for keyed rows because several HID codes share a legend.
  id: string
  label: string
  sub?: string
  action: KeyAction
  hid?: HidKeyCode
  title?: string
}

export interface CatalogGroup {
  name: string
  entries: CatalogEntry[]
}

const hidEntryCache = new Map<HidKeyCode, CatalogEntry>()

export function hidEntry(code: HidKeyCode): CatalogEntry {
  const cached = hidEntryCache.get(code)
  if (cached) return cached
  const { label, qualifier } = hidLegend(code)
  const entry: CatalogEntry = { id: code, label, sub: qualifier, action: { Single: { Key: { Hid: code } } }, hid: code, title: hidName(code) }
  hidEntryCache.set(code, entry)
  return entry
}

function act(name: string, action: Action, title?: string): CatalogEntry {
  return { id: name, label: humanize(name), action: { Single: action }, title: title ?? name }
}

const LETTER = /^[A-Z]$/
const DIGIT = /^Kc\d$/
const FUNCTION = /^F(?:[1-9]|1\d|2[0-4])$/
const KEYPAD = /^(?:Kp|NumLock$)/
const MODIFIER = /^[LR](?:Ctrl|Shift|Alt|Gui)$/
const MOUSE = /^Mouse/
const MEDIA = /^(?:Audio|Media|Brightness)/
// Anchored on the three power codes: `SystemRequest` is the SysRq on a keyboard.
const COMPUTER = /^(?:System(?:Power|Sleep|Wake)$|Www)/

const PUNCTUATION = ['Minus', 'Equal', 'LeftBracket', 'RightBracket', 'Backslash', 'NonusHash', 'Semicolon', 'Quote', 'Grave', 'Comma', 'Dot', 'Slash', 'NonusBackslash'] satisfies HidKeyCode[]
const EDITING = ['Enter', 'Escape', 'Backspace', 'Tab', 'Space', 'CapsLock'] satisfies HidKeyCode[]
const NAVIGATION = ['Insert', 'Home', 'PageUp', 'Delete', 'End', 'PageDown', 'Up', 'Down', 'Left', 'Right', 'PrintScreen', 'ScrollLock', 'Pause', 'Application', 'Menu'] satisfies HidKeyCode[]
const LAUNCHERS = ['Mail', 'Calculator', 'MyComputer', 'ControlPanel', 'Assistant', 'MissionControl', 'Launchpad'] satisfies HidKeyCode[]
const KEYBOARD_CONTROL = ['Bootloader', 'Reboot', 'ClearEeprom', 'ComboOn', 'ComboOff', 'ComboToggle', 'CapsWordToggle'] satisfies KeyboardAction[]
const LIGHTING = ['BacklightToggle', 'BacklightUp', 'BacklightDown', 'BacklightStep', 'BacklightToggleBreathing', 'RgbTog', 'RgbModeForward', 'RgbModeReverse', 'RgbHui', 'RgbHud', 'RgbSai', 'RgbSad', 'RgbVai', 'RgbVad', 'RgbSpi', 'RgbSpd'] satisfies LightAction[]

// MT uses Modifier while a plain HID modifier remains a distinct action for trigger matching.
export const TAP_HOLD_MODIFIERS: CatalogEntry[] = MOD_FLAGS.map(([flag, , , code]) => ({
  id: code,
  label: code.slice(1),
  title: `Modifier: ${hidName(code)}`,
  action: { Single: { Modifier: { ...NO_MODIFIERS, [flag]: true } } },
}))

const STATIC_OSM_ENTRIES: readonly CatalogEntry[] = MOD_FLAGS.map(([flag, , , code]) => {
  const { label, qualifier } = hidLegend(code)
  return {
    id: `OSM ${code}`,
    label: `OSM ${label}`,
    sub: qualifier,
    action: sticky({ Modifier: { ...NO_MODIFIERS, [flag]: true } }),
    title: `Sticky ${hidName(code)}`,
  }
})
const STATIC_SPECIAL_ENTRIES: readonly CatalogEntry[] = [
  act('GraveEsc', { Special: 'GraveEscape' }, 'Escape, or Grave when a modifier is held'),
  act('Repeat', { Special: 'Repeat' }, 'Repeat the last key'),
]
const STATIC_CONTROL_ENTRIES: readonly CatalogEntry[] = KEYBOARD_CONTROL.map(c => act(c, { KeyboardControl: c }))
const STATIC_LIGHT_ENTRIES: readonly CatalogEntry[] = LIGHTING.map(l => act(l, { Light: l }))
const STATIC_BASIC_PREFIX: readonly CatalogEntry[] = [
  { id: 'no', label: '✕', action: 'No', title: 'No action' },
  { id: 'transparent', label: '▽', action: 'Transparent', title: 'Fall through to the layer below' },
]

const NOT_BINDABLE = new Set<HidKeyCode>(['No', 'ErrorRollover', 'PostFail', 'ErrorUndefined'])
const FIXED_CLAIMED = new Set<HidKeyCode>([...NOT_BINDABLE, ...PUNCTUATION, ...EDITING, ...NAVIGATION, ...LAUNCHERS])

export function actionCatalog(
  caps: DeviceCapabilities | undefined,
  hid: readonly HidKeyCode[] = [],
  // Morse references must fit the live table even when the firmware advertises more capacity.
  morseSlots = 0,
  macros?: readonly MacroOp[][],
): CatalogGroup[] {
  if (hid.length === 0) return []

  const hidSet = new Set<HidKeyCode>(hid)
  const letters: CatalogEntry[] = []
  const digits: CatalogEntry[] = []
  const funcs: CatalogEntry[] = []
  const keypad: CatalogEntry[] = []
  const modifiers: CatalogEntry[] = []
  const media: CatalogEntry[] = []
  const mouse: CatalogEntry[] = []
  const computer: CatalogEntry[] = []
  const other: CatalogEntry[] = []

  for (const code of hid) {
    if (LETTER.test(code)) letters.push(hidEntry(code))
    else if (DIGIT.test(code)) digits.push(hidEntry(code))
    else if (FUNCTION.test(code)) funcs.push(hidEntry(code))
    else if (KEYPAD.test(code)) keypad.push(hidEntry(code))
    else if (MODIFIER.test(code)) modifiers.push(hidEntry(code))
    else if (MEDIA.test(code)) media.push(hidEntry(code))
    else if (MOUSE.test(code)) mouse.push(hidEntry(code))
    else if (COMPUTER.test(code)) computer.push(hidEntry(code))
    else if (!FIXED_CLAIMED.has(code)) other.push(hidEntry(code))
  }

  const pickList = (list: readonly HidKeyCode[]) => list.filter(code => hidSet.has(code)).map(hidEntry)
  const numLayers = caps?.num_layers ?? 0
  const layerEntries: CatalogEntry[] = []
  const layerSpecs: readonly [string, (l: number) => Action, (l: number) => string][] = [
    ['MO', l => ({ LayerOn: l }), l => `Hold for layer ${l}`],
    ['TG', l => ({ LayerToggle: l }), l => `Toggle layer ${l}`],
    ['TO', l => ({ LayerToggleOnly: l }), l => `Activate only layer ${l}`],
    ['OSL', l => ({ LayerOn: l }), l => `Sticky layer ${l}`],
    ['DF', l => ({ DefaultLayer: l }), l => `Default layer ${l}`],
    ['PDF', l => ({ PersistentDefaultLayer: l }), l => `Persistent default layer ${l}`],
    ['LOFF', l => ({ LayerOff: l }), l => `Turn layer ${l} off`],
  ]
  for (const [prefix, makeAction, makeTitle] of layerSpecs) {
    if (prefix === 'PDF' && !caps?.storage_enabled) continue
    for (let l = 0; l < numLayers; l++) {
      const entry = act(`${prefix} ${l}`, makeAction(l), makeTitle(l))
      layerEntries.push(prefix === 'OSL' ? { ...entry, action: sticky(makeAction(l)) } : entry)
    }
  }
  if (numLayers > 1) layerEntries.push(act('TriLower', 'TriLayerLower'))
  if (numLayers > 2) layerEntries.push(act('TriUpper', 'TriLayerUpper'))

  const advancedEntries: CatalogEntry[] = [...STATIC_OSM_ENTRIES, ...STATIC_SPECIAL_ENTRIES]
  const maxMacros = caps?.max_macros ?? 0
  for (let i = 0; i < maxMacros; i++) {
    if (caps?.macros_writable || macros?.[i]?.length)
      advancedEntries.push(act(`Macro ${i}`, { TriggerMacro: i }))
  }
  for (let i = 0; i < morseSlots; i++) {
    advancedEntries.push({
      id: `Morse ${i}`,
      label: `Morse ${i}`,
      action: { Morse: i },
      title: `Morse key ${i} — tap/hold patterns from the Morse screen`,
    })
  }

  const groups: CatalogGroup[] = [
    {
      name: 'Basic',
      entries: [
        ...STATIC_BASIC_PREFIX,
        ...letters,
        ...digits,
        ...pickList(PUNCTUATION),
        ...pickList(EDITING),
        ...funcs,
        ...pickList(NAVIGATION),
        ...keypad,
        ...modifiers,
      ],
    },
    { name: 'Media', entries: media },
    { name: 'Mouse', entries: mouse },
    { name: 'System', entries: [...computer, ...pickList(LAUNCHERS)] },
    { name: 'Layer', entries: layerEntries },
    { name: 'Advanced', entries: advancedEntries },
    { name: 'Control', entries: STATIC_CONTROL_ENTRIES.filter(e => e.id !== 'ClearEeprom' || caps?.storage_enabled) },
  ]

  const wireless = wirelessKeys(caps)
  if (wireless.length > 0) {
    groups.push({
      name: 'Wireless',
      entries: wireless.map(w => ({
        id: `User ${w.id}`,
        label: w.label,
        sub: w.sub,
        action: { Single: { User: w.id } },
        title: w.title,
      })),
    })
  }

  if (caps?.lighting_enabled) {
    groups.push({ name: 'Light', entries: [...STATIC_LIGHT_ENTRIES] })
  }

  if (other.length > 0) groups.push({ name: 'Other', entries: other })

  return groups
}

export function asAction(action: KeyAction): Action | null {
  if (action === 'No') return 'No'
  if (typeof action === 'object' && 'Single' in action) return action.Single
  if (typeof action === 'object' && 'Tap' in action) return action.Tap
  return null
}

export function asHidKey(action: KeyAction): HidKeyCode | null {
  const plain = asAction(action)
  if (plain === null || typeof plain !== 'object' || !('Key' in plain)) return null
  const code = plain.Key
  return typeof code === 'object' && 'Hid' in code ? code.Hid : null
}
