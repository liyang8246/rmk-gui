import type { Action, DeviceCapabilities, HidKeyCode, KeyAction, ModifierCombination } from '../rynk'
import type { KeyIcon } from './icons'
import { match, P } from 'ts-pattern'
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

function hidCap(code: HidKeyCode): CapLegend {
  const { label, qualifier } = hidLegend(code)
  const side = qualifier === 'left' ? 'L' : qualifier === 'right' ? 'R' : undefined
  return {
    main: label === 'Gui' ? 'GUI' : label,
    side,
    icon: KEY_ICONS[code],
    tint: side ? 'mod' : TRANSPORT_KEY.test(code) ? 'wireless' : 'base',
  }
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
function actionLegend(action: Action, caps?: DeviceCapabilities): CapLegend {
  if (typeof action === 'object' && 'Key' in action && 'Hid' in action.Key)
    return hidCap(action.Key.Hid)

  return match(action)
    .with({ LayerOn: P.select() }, l => layerLegend('MO', l))
    .with({ LayerOnWithModifier: P.select() }, ([l]) => layerLegend('MO', l))
    .with({ LayerOff: P.select() }, l => layerLegend('Off', l))
    .with({ LayerToggle: P.select() }, l => layerLegend('TG', l))
    .with({ LayerToggleOnly: P.select() }, l => layerLegend('TO', l))
    .with({ DefaultLayer: P.select() }, l => layerLegend('DF', l))
    .with({ PersistentDefaultLayer: P.select() }, l => layerLegend('PDF', l))
    .with({ OneShotLayer: P.select() }, l => layerLegend('OSL', l))
    .with('TriLayerLower', () => ({ main: 'TriLower', tint: 'layer' as const }))
    .with('TriLayerUpper', () => ({ main: 'TriUpper', tint: 'layer' as const }))
    .with({ TriggerMacro: P.select() }, m => ({ main: `Macro ${m}`, tint: 'macro' as const }))
    .with({ Modifier: P.select() }, m => ({ main: modifierLabel(m), tint: 'mod' as const }))
    .with({ KeyWithModifier: P.select() }, ([k, m]) => ({
      ...hidCap(k),
      tag: `+ ${chordLegend(m)}`,
      tint: 'mod' as const,
    }))
    .with({ OneShotModifier: P.select() }, m => ({ main: 'OSM', tag: modifierLabel(m), tint: 'mod' as const }))
    .with({ OneShotKey: P.select() }, k => ({ main: 'OSK', tag: hidLabel(k), tint: 'mod' as const }))
    .with({ KeyboardControl: P.select() }, c => ({
      main: ({ ComboToggle: 'Combo', CapsWordToggle: 'Caps Word', ClearEeprom: 'Clear' } as Record<string, string>)[c] ?? humanize(c),
      tag: c === 'ComboToggle' ? 'Toggle' : c === 'ClearEeprom' ? 'EEPROM' : undefined,
      tint: (TRANSPORT_CONTROL.test(c) ? 'wireless' : 'base') as Tint,
    }))
    // Profile, output and dongle keys: the same blue as the other keys that
    // change how the board reaches a host, named when `caps` says what they do.
    // The picker carries the `hold 5s` note; on a 1u cap the name is all that fits.
    .with({ User: P.select() }, id => ({
      main: wirelessKey(id, caps)?.label ?? `User ${id}`,
      tint: 'wireless' as const,
    }))
    .otherwise(a => ({ main: humanize(actionLabel(a)), tint: 'base' as const }))
}

export function capLegend(action: KeyAction, caps?: DeviceCapabilities): CapLegend {
  if (typeof action === 'object' && 'Single' in action) return actionLegend(action.Single, caps)

  const legend = (a: Action) => actionLegend(a, caps)
  if (action === 'No') return { main: '—', tint: 'trns' }
  if (action === 'Transparent') return { main: '▽', tint: 'trns' }
  return match(action)
    .with({ Tap: P.select() }, a => ({ ...legend(a), tag: 'tap' }))
    // A hold-tap reads as its tap key, with the hold target underneath — the
    // shape the design gives LT(n, key) and MT(mod, key).
    .with({ TapHold: P.select() }, ([tap, hold]) => {
      const held = legend(hold)
      const tapped = legend(tap)
      const modifier = typeof hold === 'object' && 'Modifier' in hold ? chordLegend(hold.Modifier) : ''
      const heldName = modifier || (held.side ?? '') + held.main
      return { ...tapped, tag: `Hold ${heldName}`, tint: held.tint }
    })
    .with({ Morse: P.select() }, m => ({ main: `Morse ${m}`, tint: 'macro' as const }))
    .exhaustive()
}

export function ruleLegend(action: KeyAction, caps?: DeviceCapabilities) {
  const { main, tag, side } = capLegend(action, caps)
  const direction: Record<string, string> = { '↓': 'Down', '↑': 'Up', '←': 'Left', '→': 'Right' }
  return { label: direction[main] ?? main, side, detail: tag, description: pickerBindingLabel(action, caps) }
}

export function pickerBindingLabel(action: KeyAction, caps?: DeviceCapabilities): string {
  function name(action: Action) {
    if (typeof action === 'object' && 'User' in action) return wirelessKey(action.User, caps)?.label ?? actionName(action)
    return actionName(action)
  }
  if (typeof action === 'object') {
    if ('Single' in action) return name(action.Single)
    if ('TapHold' in action) return `${name(action.TapHold[0])} · Hold ${name(action.TapHold[1])}`
  }
  return keyActionText(action)
}
