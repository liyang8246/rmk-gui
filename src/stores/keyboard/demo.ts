import type { HidKeyCode, Key, KeyAction } from '../../rynk'
import type { KeyboardConfig, KeyboardDevice } from './types'
import { emptyFork, emptyMorse } from './slots'

function key(code: HidKeyCode): KeyAction {
  return { Single: { Key: { Hid: code } } }
}

function keys(...codes: HidKeyCode[]): KeyAction[] {
  return codes.map(key)
}

const CHOC_WIDTH = 18
const CHOC_HEIGHT = 17

// Switch centres in millimetres from the Sweep v2.2 PCB, mirrored across the gap between the halves.
function sweepRow(row: number, centres: [x: number, y: number, rotation?: number][]): Key[] {
  const left = centres.map(([x, y, r = 0], col): Key => ({
    row,
    col,
    rect: { x: x / CHOC_WIDTH, y: y / CHOC_WIDTH, w: 1, h: CHOC_HEIGHT / CHOC_WIDTH },
    r,
    rect2: undefined,
    pivot: undefined,
  }))
  const right = [...left].reverse().map((key, col) => ({
    ...key,
    row: row + 4,
    col,
    rect: { ...key.rect, x: 11 - key.rect.x },
    r: -key.r,
  }))
  return [...left, ...right]
}

function thumbs(first: KeyAction, second: KeyAction): KeyAction[] {
  return [first, second, 'No', 'No', 'No']
}

export function createDemoKeyboard(): { device: KeyboardDevice, config: KeyboardConfig } {
  const stagger = [19, 7, 0, 5.5, 8]
  const switches = [
    ...[0, 1, 2].flatMap(row => sweepRow(row, stagger.map((y, col) => [col * CHOC_WIDTH, y + row * CHOC_HEIGHT]))),
    ...sweepRow(3, [[63.97, 59.7, 15], [82.53, 67.7, 30]]),
  ]
  const base: KeyAction[][] = [
    keys('Q', 'W', 'E', 'R', 'T'),
    [...keys('A', 'S', 'D'), { TapHold: [{ Key: { Hid: 'F' } }, { Key: { Hid: 'LShift' } }, 0] }, key('G')],
    keys('Z', 'X', 'C', 'V', 'B'),
    thumbs(key('Backspace'), key('Space')),
    keys('Y', 'U', 'I', 'O', 'P'),
    [key('H'), { TapHold: [{ Key: { Hid: 'J' } }, { Key: { Hid: 'RAlt' } }, 0] }, ...keys('K', 'L', 'Semicolon')],
    keys('N', 'M', 'Comma', 'Dot', 'Slash'),
    thumbs({ Single: { LayerOn: 1 } }, key('Enter')),
  ]
  const fn: KeyAction[][] = [
    keys('F1', 'F2', 'F3', 'F4', 'F5'),
    keys('Kc1', 'Kc2', 'Kc3', 'Kc4', 'Kc5'),
    keys('LCtrl', 'LGui', 'LAlt', 'LShift', 'Tab'),
    thumbs(key('Delete'), key('Escape')),
    keys('F6', 'F7', 'F8', 'F9', 'F10'),
    keys('Kc6', 'Kc7', 'Kc8', 'Kc9', 'Kc0'),
    [...keys('Left', 'Down', 'Up', 'Right'), { Single: { TriggerMacro: 0 } }],
    thumbs('Transparent', 'Transparent'),
  ]
  const config: KeyboardConfig = {
    keymap: [base, fn],
    defaultLayer: 0,
    behavior: {
      combo_timeout_ms: 50,
      oneshot_timeout_ms: 1000,
      tap_interval_ms: 10,
      tap_capslock_interval_ms: 20,
      morse_prior_idle_time_ms: 120,
      morse_default_profile: { ...emptyMorse().profile, hold_timeout_ms: 200, gap_timeout_ms: 200 },
    },
    combos: [
      { actions: keys('J', 'K'), output: key('Escape'), layer: undefined },
      { actions: [], output: 'No', layer: undefined },
    ],
    macros: [Array.from('RMK', c => ({ Char: c.charCodeAt(0) })), [], [], []],
    morses: [emptyMorse(), emptyMorse()],
    forks: [emptyFork()],
    encoders: [],
  }
  const device: KeyboardDevice = {
    info: {
      product_name: 'Ferris Sweep (demo)',
      manufacturer: 'RMK',
      serial_number: 'demo-ferris-sweep',
      vendor_id: 0,
      product_id: 0,
      rmk_version: { major: 0, minor: 9, patch: 0 },
    },
    version: { major: 0, minor: 3 },
    layout: { default_variant: 0, variants: [{ name: 'Ferris Sweep', keys: switches, encoders: [] }] },
    capabilities: {
      num_layers: config.keymap.length,
      num_rows: base.length,
      num_cols: base[0]!.length,
      num_encoders: 0,
      max_combos: config.combos.length,
      max_combo_keys: 4,
      max_macros: config.macros.length,
      macros_writable: true,
      macro_space_size: 0,
      max_morses: config.morses.length,
      max_patterns_per_key: 4,
      max_forks: config.forks.length,
      storage_enabled: false,
      lighting_enabled: false,
      is_split: true,
      num_split_peripherals: 1,
      ble_enabled: false,
      num_ble_profiles: 0,
      max_connections: 0,
      dongle_profile: undefined,
      max_payload_size: 0,
      max_bulk_keys: 0,
      max_bulk_items: 0,
      bulk_transfer_supported: false,
    },
  }
  return { device, config }
}
