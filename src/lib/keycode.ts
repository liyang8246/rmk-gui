import type { Action, HidKeyCode, KeyAction, KeyCode, ModifierCombination } from '../rynk'

/// How a keycode reads on a keycap and in the picker: a short label, plus an
/// optional qualifier that separates codes sharing one label. Both keyboard-page
/// `KbMute` and consumer-page `AudioMute` say "Mute", and only the qualifier
/// tells them apart. Anything absent falls back to the name rynk generated.
const LEGEND: Partial<Record<HidKeyCode, readonly [string, string?, string?]>> = {
  // Digits and punctuation print as themselves.
  Kc1: ['1'],
  Kc2: ['2'],
  Kc3: ['3'],
  Kc4: ['4'],
  Kc5: ['5'],
  Kc6: ['6'],
  Kc7: ['7'],
  Kc8: ['8'],
  Kc9: ['9'],
  Kc0: ['0'],
  Minus: ['-'],
  Equal: ['='],
  LeftBracket: ['['],
  RightBracket: [']'],
  Backslash: ['\\'],
  Semicolon: [';'],
  Quote: ['\''],
  Grave: ['`'],
  Comma: [','],
  Dot: ['.'],
  Slash: ['/'],
  NonusHash: ['#', 'non-US'],
  NonusBackslash: ['\\', 'non-US'],

  // Editing and navigation.
  Escape: ['Esc'],
  Backspace: ['Bksp', undefined, 'Backspace'],
  Delete: ['Del'],
  Insert: ['Ins'],
  PageUp: ['PgUp'],
  PageDown: ['PgDn'],
  PrintScreen: ['PrtSc'],
  ScrollLock: ['ScrLk'],
  CapsLock: ['Caps'],
  Application: ['Menu'],
  Left: ['\u2190'],
  Right: ['\u2192'],
  Up: ['\u2191'],
  Down: ['\u2193'],
  SystemRequest: ['SysRq'],
  AlternateErase: ['Alt Erase'],
  ClearAgain: ['Clr Again'],
  Crsel: ['CrSel'],
  Exsel: ['ExSel'],
  Separator: ['Sep'],

  // Modifiers keep one label; the side is the qualifier, as on a real keycap.
  LCtrl: ['Ctrl', 'left'],
  RCtrl: ['Ctrl', 'right'],
  LShift: ['Shift', 'left'],
  RShift: ['Shift', 'right'],
  LAlt: ['Alt', 'left'],
  RAlt: ['Alt', 'right'],
  LGui: ['Gui', 'left'],
  RGui: ['Gui', 'right'],

  // Keypad. The glyph is the same as the main block's, so every one of these
  // needs the qualifier to be legible.
  NumLock: ['Num Lk'],
  KpSlash: ['/', 'num'],
  KpAsterisk: ['*', 'num'],
  KpMinus: ['\u2212', 'num'],
  KpPlus: ['+', 'num'],
  KpEnter: ['Enter', 'num'],
  KpEqual: ['=', 'num'],
  KpEqualAs400: ['=', 'num'],
  KpDot: ['.', 'num'],
  KpComma: [',', 'num'],
  Kp1: ['1', 'num'],
  Kp2: ['2', 'num'],
  Kp3: ['3', 'num'],
  Kp4: ['4', 'num'],
  Kp5: ['5', 'num'],
  Kp6: ['6', 'num'],
  Kp7: ['7', 'num'],
  Kp8: ['8', 'num'],
  Kp9: ['9', 'num'],
  Kp0: ['0', 'num'],

  // Keyboard-page audio and power, distinct from the consumer-page keys below.
  KbMute: ['Mute', 'kbd'],
  KbVolumeUp: ['Vol +', 'kbd'],
  KbVolumeDown: ['Vol \u2212', 'kbd'],
  KbPower: ['Power', 'kbd'],
  LockingCapsLock: ['Caps', 'locking'],
  LockingNumLock: ['Num Lk', 'locking'],
  LockingScrollLock: ['ScrLk', 'locking'],

  // Consumer page: media transport, volume, brightness, launchers.
  AudioMute: ['Mute'],
  AudioVolUp: ['Vol +'],
  AudioVolDown: ['Vol \u2212'],
  MediaPlayPause: ['Play'],
  MediaNextTrack: ['Next'],
  MediaPrevTrack: ['Prev'],
  MediaStop: ['Stop', 'media'],
  MediaFastForward: ['FFwd'],
  MediaRewind: ['Rew'],
  MediaSelect: ['Media'],
  MediaEject: ['Eject'],
  BrightnessUp: ['Bright +'],
  BrightnessDown: ['Bright \u2212'],
  Calculator: ['Calc'],
  MyComputer: ['Files'],
  ControlPanel: ['Ctrl Panel'],
  Assistant: ['Assist'],
  MissionControl: ['Mission'],
  Launchpad: ['Launch'],
  SystemPower: ['Power'],
  SystemSleep: ['Sleep'],
  SystemWake: ['Wake'],

  // Browser keys all share labels with ordinary keys, hence the qualifier.
  WwwSearch: ['Search', 'web'],
  WwwHome: ['Home', 'web'],
  WwwBack: ['Back', 'web'],
  WwwForward: ['Fwd', 'web'],
  WwwStop: ['Stop', 'web'],
  WwwRefresh: ['Reload', 'web'],
  WwwFavorites: ['Bookmark', 'web'],

  // Mouse: direction glyphs for movement, the usual names for the buttons.
  MouseUp: ['\u25B2', 'move'],
  MouseDown: ['\u25BC', 'move'],
  MouseLeft: ['\u25C0', 'move'],
  MouseRight: ['\u25B6', 'move'],
  MouseBtn1: ['Left', 'click'],
  MouseBtn2: ['Right', 'click'],
  MouseBtn3: ['Middle', 'click'],
  MouseBtn4: ['Back', 'click'],
  MouseBtn5: ['Fwd', 'click'],
  MouseBtn6: ['Btn 6', 'click'],
  MouseBtn7: ['Btn 7', 'click'],
  MouseBtn8: ['Btn 8', 'click'],
  MouseWheelUp: ['Whl \u25B2'],
  MouseWheelDown: ['Whl \u25BC'],
  MouseWheelLeft: ['Whl \u25C0'],
  MouseWheelRight: ['Whl \u25B6'],
  MouseAccel0: ['Acc 0'],
  MouseAccel1: ['Acc 1'],
  MouseAccel2: ['Acc 2'],
}

const INTERNATIONAL = /^International(\d)$/
const LANGUAGE = /^Language(\d)$/

export interface HidLegend {
  label: string
  /// Set only where the label alone would be ambiguous.
  qualifier?: string
  /// The unabbreviated name, for keys drawn wide enough to hold it.
  long?: string
}

const hidLegendCache = new Map<HidKeyCode, HidLegend>()

export function hidLegend(code: HidKeyCode): HidLegend {
  const cached = hidLegendCache.get(code)
  if (cached) return cached
  const known = LEGEND[code]
  let res: HidLegend
  if (known) {
    res = { label: known[0], qualifier: known[1], long: known[2] }
  }
  else {
    const intl = INTERNATIONAL.exec(code)
    if (intl) {
      res = { label: `Intl ${intl[1]}`, qualifier: 'intl' }
    }
    else {
      const lang = LANGUAGE.exec(code)
      res = lang ? { label: `Lang ${lang[1]}`, qualifier: 'intl' } : { label: code }
    }
  }
  hidLegendCache.set(code, res)
  return res
}

/// Firmware action names are one CamelCase token — `CapsWordToggle` — which a
/// fixed-width chip can only clip, because there is nowhere to break it. Spacing
/// the words gives the renderer somewhere to wrap.
const KEEP_JOINED: Record<string, string> = {
  CapsWordToggle: 'CapsWord Toggle',
}

export function humanize(name: string): string {
  return KEEP_JOINED[name] ?? name.replace(/([a-z\d])([A-Z])/g, '$1 $2')
}

export function hidLabel(code: HidKeyCode): string {
  return hidLegend(code).label
}

export const MOD_FLAGS = [
  ['left_ctrl', 'LC', 'Left Ctrl'],
  ['left_shift', 'LS', 'Left Shift'],
  ['left_alt', 'LA', 'Left Alt'],
  ['left_gui', 'LG', 'Left GUI'],
  ['right_ctrl', 'RC', 'Right Ctrl'],
  ['right_shift', 'RS', 'Right Shift'],
  ['right_alt', 'RA', 'Right Alt'],
  ['right_gui', 'RG', 'Right GUI'],
] as const satisfies readonly (readonly [keyof ModifierCombination, string, string])[]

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

export function modifierLabel(mods: ModifierCombination): string {
  const on = MOD_FLAGS.filter(([flag]) => mods[flag]).map(([, name]) => name)
  return on.length ? on.join('+') : 'none'
}

function hidText(code: HidKeyCode): string {
  const { label, qualifier } = hidLegend(code)
  if (qualifier === 'left' || qualifier === 'right')
    return `${qualifier === 'left' ? 'Left' : 'Right'} ${label === 'Gui' ? 'GUI' : label}`
  if (qualifier === 'num') return code === 'KpEqualAs400' ? 'Keypad = AS/400' : `Keypad ${label}`
  return label
}

export function hidName(code: HidKeyCode): string {
  const { qualifier, label } = hidLegend(code)
  if (qualifier === 'left' || qualifier === 'right' || qualifier === 'num') return hidText(code)
  if (code === 'Left' || code === 'Right' || code === 'Up' || code === 'Down') return `${code} arrow`
  if (qualifier === 'kbd') return `Keyboard ${humanize(code.slice(2))}`
  if (qualifier === 'web') return `Web ${humanize(code.slice(3))}`
  if (qualifier === 'click') return `Mouse ${label.replace('Btn', 'Button').replace('Fwd', 'Forward')} click`
  if (code === 'AudioVolUp') return 'Volume Up'
  if (code === 'AudioVolDown') return 'Volume Down'
  if (/^Kc\d$/.test(code)) return label
  return humanize(code)
}

export function keyCodeLabel(code: KeyCode): string {
  if ('Hid' in code) return hidText(code.Hid)
  return 'Consumer' in code ? code.Consumer : code.SystemControl
}

export function actionLabel(action: Action): string {
  if (action === 'No') return '✕'
  if (action === 'TriLayerLower') return 'TriLower'
  if (action === 'TriLayerUpper') return 'TriUpper'
  if ('Key' in action) return keyCodeLabel(action.Key)
  if ('Modifier' in action) return modifierLabel(action.Modifier)
  if ('KeyWithModifier' in action) return `${modifierLabel(action.KeyWithModifier[1])}+${hidText(action.KeyWithModifier[0])}`
  if ('LayerOn' in action) return `MO ${action.LayerOn}`
  if ('LayerOnWithModifier' in action) return `MO ${action.LayerOnWithModifier[0]}+${modifierLabel(action.LayerOnWithModifier[1])}`
  if ('LayerOff' in action) return `LOFF ${action.LayerOff}`
  if ('LayerToggle' in action) return `TG ${action.LayerToggle}`
  if ('DefaultLayer' in action) return `DF ${action.DefaultLayer}`
  if ('LayerToggleOnly' in action) return `TO ${action.LayerToggleOnly}`
  if ('TriggerMacro' in action) return `Macro ${action.TriggerMacro}`
  if ('OneShotLayer' in action) return `OSL ${action.OneShotLayer}`
  if ('OneShotModifier' in action) return `OSM ${modifierLabel(action.OneShotModifier)}`
  if ('OneShotKey' in action) return `OSK ${hidText(action.OneShotKey)}`
  if ('Light' in action) return action.Light
  if ('KeyboardControl' in action) return action.KeyboardControl
  if ('Special' in action) return action.Special
  if ('User' in action) return `User ${action.User}`
  if ('PersistentDefaultLayer' in action) return `PDF ${action.PersistentDefaultLayer}`
  if ('Steno' in action) return `Steno ${action.Steno}`
  return action satisfies never
}

export interface KeyLabel {
  main: string
  /// Second line on the cap: the hold action, or what makes this not a plain key.
  sub?: string
}

export function keyActionLabel(action: KeyAction): KeyLabel {
  if (action === 'No') return { main: '✕' }
  if (action === 'Transparent') return { main: '▽' }
  if ('Single' in action) return { main: actionLabel(action.Single) }
  if ('Tap' in action) return { main: actionLabel(action.Tap), sub: 'tap' }
  if ('TapHold' in action) return { main: actionLabel(action.TapHold[0]), sub: actionLabel(action.TapHold[1]) }
  if ('Morse' in action) return { main: `Morse ${action.Morse}`, sub: 'morse' }
  return action satisfies never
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
  if ('OneShotLayer' in a) return 'OneShotLayer' in b && a.OneShotLayer === b.OneShotLayer
  if ('OneShotModifier' in a) return 'OneShotModifier' in b && sameMods(a.OneShotModifier, b.OneShotModifier)
  if ('OneShotKey' in a) return 'OneShotKey' in b && a.OneShotKey === b.OneShotKey
  if ('Light' in a) return 'Light' in b && a.Light === b.Light
  if ('KeyboardControl' in a) return 'KeyboardControl' in b && a.KeyboardControl === b.KeyboardControl
  if ('Special' in a) return 'Special' in b && a.Special === b.Special
  if ('User' in a) return 'User' in b && a.User === b.User
  if ('PersistentDefaultLayer' in a) return 'PersistentDefaultLayer' in b && a.PersistentDefaultLayer === b.PersistentDefaultLayer
  if ('Steno' in a) return 'Steno' in b && a.Steno === b.Steno
  return false
}

export function sameKeyAction(a: KeyAction | undefined, b: KeyAction | undefined): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if ('Single' in a) return 'Single' in b && sameAction(a.Single, b.Single)
  if ('Tap' in a) return 'Tap' in b && sameAction(a.Tap, b.Tap)
  if ('Morse' in a) return 'Morse' in b && a.Morse === b.Morse
  if ('TapHold' in a) return 'TapHold' in b && a.TapHold[2] === b.TapHold[2] && sameAction(a.TapHold[0], b.TapHold[0]) && sameAction(a.TapHold[1], b.TapHold[1])
  return false
}

function modifierNames(mods: ModifierCombination) {
  return MOD_FLAGS.filter(([flag]) => mods[flag]).map(([, , name]) => name).join(' + ')
}

export function actionName(action: Action): string {
  if (action === 'No') return 'No action'
  if (typeof action === 'object') {
    if ('Key' in action && 'Hid' in action.Key) return hidName(action.Key.Hid)
    if ('KeyWithModifier' in action) {
      const [code, mods] = action.KeyWithModifier
      return [modifierNames(mods), hidName(code)].filter(Boolean).join(' + ')
    }
    if ('Modifier' in action) return modifierNames(action.Modifier)
    if ('OneShotModifier' in action) return `One-shot ${modifierNames(action.OneShotModifier)}`
  }
  return actionLabel(action)
}

/// Flat text for lists, pickers and the accessible name of a keycap.
export function keyActionText(action: KeyAction): string {
  if (action === 'No') return 'No action'
  if (action === 'Transparent') return 'Transparent'
  if ('Single' in action) return actionName(action.Single)
  if ('Tap' in action) return `${actionName(action.Tap)} / tap`
  if ('TapHold' in action) return `${actionName(action.TapHold[0])} / ${actionName(action.TapHold[1])}`
  return `Morse ${action.Morse}`
}
