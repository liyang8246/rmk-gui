import type { Action, HidKeyCode, Key, KeyAction, StickyProfile } from '../../rynk'
import type { KeyboardConfig, KeyboardDevice } from './types'
import { DOUBLE_TAP, HOLD, HOLD_AFTER_TAP, TAP } from '../../lib/morse'
import { emptyFork, emptyKeyGroup, emptyMorse } from './slots'

function action(code: HidKeyCode): Action {
  return { Key: { Hid: code } }
}

function key(code: HidKeyCode): KeyAction {
  return { Single: action(code) }
}

function keys(...codes: HidKeyCode[]): KeyAction[] {
  return codes.map(key)
}

export const demoSelection = { row: 5, col: 1 }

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
  const stagger = [19, 7, 0, 5.5, 8.002]
  const switches = [
    ...[0, 1, 2].flatMap(row => sweepRow(row, stagger.map((y, col) => [col * CHOC_WIDTH, y + row * CHOC_HEIGHT]))),
    ...sweepRow(3, [[63.97, 59.7, 15], [82.53, 67.7, 30]]),
  ]
  const base: KeyAction[][] = [
    keys('Q', 'W', 'E', 'R', 'T'),
    keys('A', 'S', 'D', 'F', 'G'),
    keys('Z', 'X', 'C', 'V', 'B'),
    thumbs(key('Backspace'), key('Space')),
    keys('Y', 'U', 'I', 'O', 'P'),
    keys('H', 'J', 'K', 'L', 'Semicolon'),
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
    thumbs({ TapHold: [action('Space'), action('RAlt'), 0] }, 'Transparent'),
  ]
  const shiftBackspace = emptyFork()
  shiftBackspace.trigger = key('Backspace')
  shiftBackspace.match_any.modifiers.left_shift = true
  shiftBackspace.positive_output = key('Delete')
  shiftBackspace.negative_output = key('Backspace')
  const altJ = emptyFork()
  altJ.trigger = key('J')
  altJ.match_any.modifiers.right_alt = true
  altJ.positive_output = key('Down')
  altJ.negative_output = key('J')
  const stickyDefault: StickyProfile = {
    release_on: { key: 'AfterRelease', layer_change: false },
    ignore: emptyKeyGroup(),
    wait_timeout_ms: 1000,
    hold_timeout_ms: 250,
  }
  const config: KeyboardConfig = {
    keymap: [base, fn],
    defaultLayer: 0,
    stickyDefault,
    stickyProfiles: [
      {
        release_on: { key: 'BeforePress', layer_change: false },
        ignore: { builtin: { ...emptyKeyGroup().builtin, modifier: true }, keys: [{ Action: action('Tab') }, { Pos: demoSelection }] },
        wait_timeout_ms: 0,
        hold_timeout_ms: 250,
      },
      stickyDefault,
    ],
    autoMouseLayers: [{
      device_id: undefined,
      target_layer: 1,
      timeout_ms: 500,
      threshold: 1,
      deactivate_on_key: true,
      deactivate_except: { builtin: { ...emptyKeyGroup().builtin, modifier: true, mouse: true }, keys: [] },
      reset_timeout_on_key: false,
    }],
    behavior: {
      combo_timeout_ms: 50,
      tap_interval_ms: 20,
      tap_capslock_interval_ms: 80,
      morse_prior_idle_time_ms: 125,
      morse_default_profile: { ...emptyMorse().profile, hold_timeout_ms: 200, gap_timeout_ms: 200 },
    },
    combos: [
      { actions: keys('J', 'K'), output: key('Escape'), layer: undefined },
      { actions: keys('LCtrl', 'LAlt', 'LShift', 'K'), output: { Single: { TriggerMacro: 0 } }, layer: 0 },
      { actions: keys('Home', 'End', 'PageUp', 'PageDown'), output: key('Tab'), layer: 1 },
      { actions: [], output: 'No', layer: undefined },
    ],
    macros: [
      [{ Press: action('LGui') }, { Tap: action('C') }, { Release: action('LGui') }, { Delay: 80 }],
      [...Array.from('Thanks!', c => ({ Char: c.charCodeAt(0) })), { Tap: action('Enter') }],
      [],
      [],
    ],
    morses: [
      {
        ...emptyMorse(),
        actions: [[TAP, action('Escape')], [HOLD, action('LCtrl')], [DOUBLE_TAP, action('Tab')], [HOLD_AFTER_TAP, action('Enter')]],
      },
      { ...emptyMorse(), actions: [[DOUBLE_TAP, action('Space')], [HOLD, { LayerOn: 1 }]] },
      ...Array.from({ length: 6 }, emptyMorse),
    ],
    forks: [shiftBackspace, altJ, ...Array.from({ length: 6 }, emptyFork)],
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
    version: { major: 0, minor: 4 },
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
      max_patterns_per_key: 8,
      max_forks: config.forks.length,
      max_sticky_profiles: config.stickyProfiles.length,
      max_key_group_items: 16,
      key_group_pool_size: 32,
      num_auto_mouse_layers: config.autoMouseLayers.length,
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
