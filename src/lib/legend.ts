import type { Action, DeviceCapabilities, HidKeyCode, KeyAction, ModifierCombination } from '../rynk'
import type { KeyIcon } from './icons'
import { actionLabel, actionName, hidLabel, hidLegend, humanize, keyActionText, MOD_FLAGS, modifierLabel } from './keycode'
import { wirelessKey } from './wireless-keys'

/// Which of the design's keycap tints a binding wears. `base` is a plain key.
export type Tint = 'base' | 'mod' | 'layer' | 'macro' | 'wireless' | 'trns'

export interface CapLegend {
  main: string
  side?: 'L' | 'R'
  /// Second, smaller line: the hold target, the layer, or the modifier set.
  tag?: string
  tint: Tint
  icon?: KeyIcon
}

/// The codes the design tints blue — they change how the board talks to a host,
/// so they read as transport keys rather than as keys that type something.
const TRANSPORT_KEY = /^System(?:Power|Sleep|Wake)$/
const TRANSPORT_CONTROL = /^(?:Bootloader|Reboot|Output)/

const KEY_ICONS: Partial<Record<HidKeyCode, KeyIcon>> = {
  Backspace: 'rmk:key-backspace',
  Enter: 'rmk:key-enter',
  KpEnter: 'rmk:key-enter',
  LShift: 'rmk:key-shift',
  RShift: 'rmk:key-shift',
  Tab: 'rmk:key-tab',
  Space: 'rmk:key-space',
  Left: 'rmk:arrow-left',
  Right: 'rmk:arrow-right',
  Up: 'rmk:arrow-up',
  Down: 'rmk:arrow-down',
}

export function pickerIcon(action: KeyAction) {
  if (typeof action !== 'object' || 'Morse' in action) return undefined
  const tap = 'Single' in action ? action.Single : 'Tap' in action ? action.Tap : action.TapHold[0]
  if (typeof tap !== 'object') return undefined
  if ('KeyWithModifier' in tap) return KEY_ICONS[tap.KeyWithModifier[0]]
  if ('Key' in tap && 'Hid' in tap.Key) return KEY_ICONS[tap.Key.Hid]
}

const hidCapCache = new Map<HidKeyCode, CapLegend>()

function hidCap(code: HidKeyCode): CapLegend {
  const cached = hidCapCache.get(code)
  if (cached) return cached
  const { label, qualifier } = hidLegend(code)
  const side = qualifier === 'left' ? 'L' : qualifier === 'right' ? 'R' : undefined
  const res: CapLegend = {
    main: label === 'Gui' ? 'GUI' : label,
    side,
    icon: KEY_ICONS[code],
    tint: side ? 'mod' : TRANSPORT_KEY.test(code) ? 'wireless' : 'base',
  }
  hidCapCache.set(code, res)
  return res
}

function layerLegend(op: string, layer: number): CapLegend {
  return { main: `${op} ${layer}`, tint: 'layer' }
}

function chordLegend(mods: ModifierCombination): string {
  const active = MOD_FLAGS.filter(([flag]) => mods[flag])
  if (active.length > 4) return `${active.length} mods`
  if (active.length === 1) return active[0]![2].replace('Left ', 'L').replace('Right ', 'R')
  return ['L', 'R'].map((side) => {
    const letters = active.filter(([, code]) => code.startsWith(side)).map(([, code]) => code[1]).join('')
    return letters ? side + letters : ''
  }).filter(Boolean).join(' ')
}

/// Only the families that carry a second line or a tint are named here; anything
/// else — including a variant the firmware gains later — falls through to
/// `actionLabel` as a plain, single-line cap, which is the right default.
///
/// `caps` only names `User` keys: what each id does depends on the device's
/// `num_ble_profiles`, so without it they stay bare ids rather than guess.
const CONTROL_MAIN: Record<string, string> = {
  ComboToggle: 'Combo',
  CapsWordToggle: 'Caps Word',
  ClearEeprom: 'Clear',
}

const NO_CAP: CapLegend = { main: '—', tint: 'trns' }
const TRNS_CAP: CapLegend = { main: '▽', tint: 'trns' }
const TRI_LOWER_CAP: CapLegend = { main: 'TriLower', tint: 'layer' }
const TRI_UPPER_CAP: CapLegend = { main: 'TriUpper', tint: 'layer' }

function actionLegend(action: Action, caps?: DeviceCapabilities): CapLegend {
  if (typeof action !== 'object') {
    if (action === 'TriLayerLower') return TRI_LOWER_CAP
    if (action === 'TriLayerUpper') return TRI_UPPER_CAP
    return { main: humanize(actionLabel(action)), tint: 'base' }
  }
  if ('Key' in action && 'Hid' in action.Key) return hidCap(action.Key.Hid)
  if ('LayerOn' in action) return layerLegend('MO', action.LayerOn)
  if ('LayerOnWithModifier' in action) {
    const [layer, mods] = action.LayerOnWithModifier
    return { ...layerLegend('MO', layer), tag: `+ ${chordLegend(mods)}` }
  }
  if ('LayerOff' in action) return layerLegend('Off', action.LayerOff)
  if ('LayerToggle' in action) return layerLegend('TG', action.LayerToggle)
  if ('LayerToggleOnly' in action) return layerLegend('TO', action.LayerToggleOnly)
  if ('DefaultLayer' in action) return layerLegend('DF', action.DefaultLayer)
  if ('PersistentDefaultLayer' in action) return layerLegend('PDF', action.PersistentDefaultLayer)
  if ('OneShotLayer' in action) return layerLegend('OSL', action.OneShotLayer)
  if ('TriggerMacro' in action) return { main: `Macro ${action.TriggerMacro}`, tint: 'macro' }
  if ('Modifier' in action) return { main: modifierLabel(action.Modifier), tint: 'mod' }
  if ('KeyWithModifier' in action) {
    return { ...hidCap(action.KeyWithModifier[0]), tag: `+ ${chordLegend(action.KeyWithModifier[1])}`, tint: 'mod' }
  }
  if ('OneShotModifier' in action) return { main: 'OSM', tag: modifierLabel(action.OneShotModifier), tint: 'mod' }
  if ('OneShotKey' in action) return { main: 'OSK', tag: hidLabel(action.OneShotKey), tint: 'mod' }
  if ('KeyboardControl' in action) {
    const c = action.KeyboardControl
    return {
      main: CONTROL_MAIN[c] ?? humanize(c),
      tag: c === 'ComboToggle' ? 'Toggle' : c === 'ClearEeprom' ? 'EEPROM' : undefined,
      tint: TRANSPORT_CONTROL.test(c) ? 'wireless' : 'base',
    }
  }
  if ('User' in action) return { main: wirelessKey(action.User, caps)?.label ?? `User ${action.User}`, tint: 'wireless' }
  return { main: humanize(actionLabel(action)), tint: 'base' }
}

export function capLegend(action: KeyAction, caps?: DeviceCapabilities): CapLegend {
  if (action === 'No') return NO_CAP
  if (action === 'Transparent') return TRNS_CAP
  if ('Single' in action) return actionLegend(action.Single, caps)
  if ('Tap' in action) {
    const face = actionLegend(action.Tap, caps)
    return { ...face, tag: face.tag ? `${face.tag} · tap` : 'tap' }
  }
  if ('TapHold' in action) {
    const [tap, hold] = action.TapHold
    const held = actionLegend(hold, caps)
    const tapped = actionLegend(tap, caps)
    const modifier = typeof hold === 'object' && 'Modifier' in hold ? chordLegend(hold.Modifier) : ''
    const heldName = modifier || (held.side ?? '') + held.main
    const holdTag = held.tag ? `Hold ${heldName} ${held.tag}` : `Hold ${heldName}`
    return { ...tapped, tag: tapped.tag ? `${tapped.tag} · ${holdTag}` : holdTag, tint: held.tint }
  }
  if ('Morse' in action) return { main: `Morse ${action.Morse}`, tint: 'macro' }
  return action satisfies never
}

export function ruleLegend(action: KeyAction, caps?: DeviceCapabilities) {
  const { main, tag, side } = capLegend(action, caps)
  const direction: Record<string, string> = { '↓': 'Down', '↑': 'Up', '←': 'Left', '→': 'Right' }
  return { label: direction[main] ?? main, side, detail: tag, description: pickerBindingLabel(action, caps) }
}

export function pickerBindingLabel(action: KeyAction, caps?: DeviceCapabilities): string {
  function name(action: Action) {
    if (typeof action === 'object' && 'User' in action) return wirelessKey(action.User, caps)?.label ?? actionName(action)
    if (typeof action === 'object' && 'Modifier' in action) return `Mod(${modifierLabel(action.Modifier)})`
    return actionName(action)
  }
  if (typeof action === 'object') {
    if ('Single' in action) return name(action.Single)
    if ('TapHold' in action) return `${name(action.TapHold[0])} · Hold ${name(action.TapHold[1])}`
  }
  return keyActionText(action)
}
