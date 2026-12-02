import type { HidKeyCode, KeyAction } from '../../rynk'
import type { KeyboardConfig, KeyboardDevice } from './types'
import { emptyFork, emptyMorse } from './slots'

function key(code: HidKeyCode): KeyAction {
  return { Single: { Key: { Hid: code } } }
}

function keys(...codes: HidKeyCode[]): KeyAction[] {
  return codes.map(key)
}

export function createDemoKeyboard(): { device: KeyboardDevice, config: KeyboardConfig } {
  const base = [
    keys('Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Backspace'),
    keys('Escape', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Semicolon', 'Enter'),
    keys('LShift', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Comma', 'Dot', 'Slash', 'RShift'),
    [
      ...keys('LCtrl', 'LGui', 'LAlt'),
      { Single: { TriggerMacro: 0 } },
      ...keys('Home', 'Space'),
      { Single: { LayerOn: 1 } },
      ...keys('RAlt', 'Left', 'Down', 'Up', 'Right'),
    ],
  ]
  const fn = [
    keys('F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'),
    keys('Grave', 'Kc1', 'Kc2', 'Kc3', 'Kc4', 'Kc5', 'Kc6', 'Kc7', 'Kc8', 'Kc9', 'Kc0', 'Delete'),
    ...base.slice(2).map(row => row.map((): KeyAction => 'Transparent')),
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
      product_name: 'Sample keyboard',
      manufacturer: 'RMK',
      serial_number: 'demo-ortho48',
      vendor_id: 0,
      product_id: 0,
      rmk_version: { major: 0, minor: 9, patch: 0 },
    },
    version: { major: 0, minor: 3 },
    layout: { default_variant: 0, variants: [] },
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
      is_split: false,
      num_split_peripherals: 0,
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
