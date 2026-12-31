import type { Action, KeyAction, KeyCode, ModifierCombination } from '../rynk'

export const NO_MODIFIERS: ModifierCombination = {
  left_ctrl: false,
  left_shift: false,
  left_alt: false,
  left_gui: false,
  right_ctrl: false,
  right_shift: false,
  right_alt: false,
  right_gui: false,
}

// RMK resolves this index, and any index without a table entry, to the default sticky profile.
export const DEFAULT_STICKY_PROFILE = 0xFF

export function sticky(action: Action, profile = DEFAULT_STICKY_PROFILE): KeyAction {
  return { Sticky: [action, profile] }
}

function sameMods(a: ModifierCombination, b: ModifierCombination): boolean {
  return a.left_ctrl === b.left_ctrl
    && a.left_shift === b.left_shift
    && a.left_alt === b.left_alt
    && a.left_gui === b.left_gui
    && a.right_ctrl === b.right_ctrl
    && a.right_shift === b.right_shift
    && a.right_alt === b.right_alt
    && a.right_gui === b.right_gui
}

function sameKeyCode(a: KeyCode, b: KeyCode): boolean {
  if (a === b) return true
  if ('Hid' in a) return 'Hid' in b && a.Hid === b.Hid
  if ('Consumer' in a) return 'Consumer' in b && a.Consumer === b.Consumer
  if ('SystemControl' in a) return 'SystemControl' in b && a.SystemControl === b.SystemControl
  return false
}

export function sameAction(a: Action, b: Action): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if ('Key' in a) return 'Key' in b && sameKeyCode(a.Key, b.Key)
  if ('Modifier' in a) return 'Modifier' in b && sameMods(a.Modifier, b.Modifier)
  if ('KeyWithModifier' in a) return 'KeyWithModifier' in b && a.KeyWithModifier[0] === b.KeyWithModifier[0] && sameMods(a.KeyWithModifier[1], b.KeyWithModifier[1])
  if ('LayerOn' in a) return 'LayerOn' in b && a.LayerOn === b.LayerOn
  if ('LayerOnWithModifier' in a) return 'LayerOnWithModifier' in b && a.LayerOnWithModifier[0] === b.LayerOnWithModifier[0] && sameMods(a.LayerOnWithModifier[1], b.LayerOnWithModifier[1])
  if ('LayerOff' in a) return 'LayerOff' in b && a.LayerOff === b.LayerOff
  if ('LayerToggle' in a) return 'LayerToggle' in b && a.LayerToggle === b.LayerToggle
  if ('DefaultLayer' in a) return 'DefaultLayer' in b && a.DefaultLayer === b.DefaultLayer
  if ('LayerToggleOnly' in a) return 'LayerToggleOnly' in b && a.LayerToggleOnly === b.LayerToggleOnly
  if ('TriggerMacro' in a) return 'TriggerMacro' in b && a.TriggerMacro === b.TriggerMacro
  if ('Light' in a) return 'Light' in b && a.Light === b.Light
  if ('KeyboardControl' in a) return 'KeyboardControl' in b && a.KeyboardControl === b.KeyboardControl
  if ('Special' in a) return 'Special' in b && a.Special === b.Special
  if ('User' in a) return 'User' in b && a.User === b.User
  if ('PersistentDefaultLayer' in a) return 'PersistentDefaultLayer' in b && a.PersistentDefaultLayer === b.PersistentDefaultLayer
  if ('Steno' in a) return 'Steno' in b && a.Steno === b.Steno
  return false
}

// RMK matches tap-hold and sticky triggers by their actions, independently of the profile.
export function sameTrigger(a: KeyAction, b: KeyAction): boolean {
  if (typeof a === 'object' && 'TapHold' in a && typeof b === 'object' && 'TapHold' in b)
    return sameAction(a.TapHold[0], b.TapHold[0]) && sameAction(a.TapHold[1], b.TapHold[1])
  if (typeof a === 'object' && 'Sticky' in a && typeof b === 'object' && 'Sticky' in b)
    return sameAction(a.Sticky[0], b.Sticky[0])
  return sameKeyAction(a, b)
}

export function sameKeyAction(a: KeyAction | undefined, b: KeyAction | undefined): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if ('Single' in a) return 'Single' in b && sameAction(a.Single, b.Single)
  if ('Tap' in a) return 'Tap' in b && sameAction(a.Tap, b.Tap)
  if ('Morse' in a) return 'Morse' in b && a.Morse === b.Morse
  if ('Sticky' in a) return 'Sticky' in b && a.Sticky[1] === b.Sticky[1] && sameAction(a.Sticky[0], b.Sticky[0])
  if ('TapHold' in a) return 'TapHold' in b && a.TapHold[2] === b.TapHold[2] && sameAction(a.TapHold[0], b.TapHold[0]) && sameAction(a.TapHold[1], b.TapHold[1])
  return false
}
