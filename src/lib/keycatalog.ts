import type { Action, DeviceCapabilities, HidKeyCode, KeyAction, KeyboardAction, LightAction, MacroOp, ModifierCombination } from '../rynk'
import { hidLegend, hidName, humanize, NO_MODIFIERS } from './keycode'
import { wirelessKeys } from './wireless-keys'

export interface CatalogEntry {
  /// Keys the picker grid. Labels collide — `Backslash` and `NonusBackslash`
  /// both print `\` — and a duplicate key tears down the each block.
  id: string
  label: string
  /// Small second line that tells colliding labels apart: `num`, `web`, `left`.
  sub?: string
  action: KeyAction
  /// Set for plain HID keys: the modifier row can re-emit them as
  /// `KeyWithModifier` without re-deriving what was picked.
  hid?: HidKeyCode
  title?: string
}

export interface CatalogGroup {
  name: string
  entries: CatalogEntry[]
}

const hidEntryCache = new Map<HidKeyCode, CatalogEntry>()

function key(code: HidKeyCode): CatalogEntry {
  const cached = hidEntryCache.get(code)
  if (cached) return cached
  const { label, qualifier } = hidLegend(code)
  const entry: CatalogEntry = { id: code, label, sub: qualifier, action: { Single: { Key: { Hid: code } } }, hid: code, title: hidName(code) }
  hidEntryCache.set(code, entry)
  return entry
}

/// `id` and `title` keep the firmware's own spelling; only the label is spaced,
/// so a long action name has somewhere to wrap on a fixed-width chip.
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

const SINGLE_MODIFIER = {
  LCtrl: 'left_ctrl',
  LShift: 'left_shift',
  LAlt: 'left_alt',
  LGui: 'left_gui',
  RCtrl: 'right_ctrl',
  RShift: 'right_shift',
  RAlt: 'right_alt',
  RGui: 'right_gui',
} as const satisfies Record<string, keyof ModifierCombination>

// MT uses Modifier while a plain HID modifier remains a distinct action for trigger matching.
export const TAP_HOLD_MODIFIERS: CatalogEntry[] = Object.entries(SINGLE_MODIFIER).map(([code, flag]) => ({
  id: code,
  label: code.slice(1),
  title: `Modifier: ${hidName(code as HidKeyCode)}`,
  action: { Single: { Modifier: { ...NO_MODIFIERS, [flag]: true } } },
}))

const STATIC_OSM_ENTRIES: readonly CatalogEntry[] = Object.entries(SINGLE_MODIFIER).map(([code, flag]) => {
  const { label, qualifier } = hidLegend(code as HidKeyCode)
  return {
    id: `OSM ${code}`,
    label: `OSM ${label}`,
    sub: qualifier,
    action: { Single: { OneShotModifier: { ...NO_MODIFIERS, [flag]: true } } } satisfies KeyAction,
    title: `One-shot ${hidName(code as HidKeyCode)}`,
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

  // Single O(N) pass classifies every pattern-matched HID code and collects unclaimed codes.
  for (let i = 0; i < hid.length; i++) {
    const code = hid[i]!
    if (LETTER.test(code)) letters.push(key(code))
    else if (DIGIT.test(code)) digits.push(key(code))
    else if (FUNCTION.test(code)) funcs.push(key(code))
    else if (KEYPAD.test(code)) keypad.push(key(code))
    else if (MODIFIER.test(code)) modifiers.push(key(code))
    else if (MEDIA.test(code)) media.push(key(code))
    else if (MOUSE.test(code)) mouse.push(key(code))
    else if (COMPUTER.test(code)) computer.push(key(code))
    else if (!FIXED_CLAIMED.has(code)) other.push(key(code))
  }

  const pickList = (list: readonly HidKeyCode[]) => {
    const out: CatalogEntry[] = []
    for (let i = 0; i < list.length; i++) {
      const code = list[i]!
      if (hidSet.has(code)) out.push(key(code))
    }
    return out
  }

  const numLayers = caps?.num_layers ?? 0
  const layerEntries: CatalogEntry[] = []
  const layerSpecs: readonly [string, (l: number) => Action, (l: number) => string][] = [
    ['MO', l => ({ LayerOn: l }), l => `Hold for layer ${l}`],
    ['TG', l => ({ LayerToggle: l }), l => `Toggle layer ${l}`],
    ['TO', l => ({ LayerToggleOnly: l }), l => `Activate only layer ${l}`],
    ['OSL', l => ({ OneShotLayer: l }), l => `One-shot layer ${l}`],
    ['DF', l => ({ DefaultLayer: l }), l => `Default layer ${l}`],
    ['PDF', l => ({ PersistentDefaultLayer: l }), l => `Persistent default layer ${l}`],
    ['LOFF', l => ({ LayerOff: l }), l => `Turn layer ${l} off`],
  ]
  for (const [prefix, makeAction, makeTitle] of layerSpecs) {
    if (prefix === 'PDF' && !caps?.storage_enabled) continue
    for (let l = 0; l < numLayers; l++) layerEntries.push(act(`${prefix} ${l}`, makeAction(l), makeTitle(l)))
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

/// `TapHold` holds plain `Action`s, so composite picks (morse, transparent)
/// cannot serve as a hold. Returns null for those.
export function asAction(action: KeyAction): Action | null {
  if (action === 'No') return 'No'
  if (typeof action === 'object' && 'Single' in action) return action.Single
  if (typeof action === 'object' && 'Tap' in action) return action.Tap
  return null
}

/// The plain HID key behind a pick, or null when it is anything richer.
export function asHidKey(action: KeyAction): HidKeyCode | null {
  const plain = asAction(action)
  if (plain === null || typeof plain !== 'object' || !('Key' in plain)) return null
  const code = plain.Key
  return typeof code === 'object' && 'Hid' in code ? code.Hid : null
}
