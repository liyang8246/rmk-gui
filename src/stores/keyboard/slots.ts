import type { Fork, KeyGroup, Morse, StateBits } from '../../rynk'
import { NO_MODIFIERS } from '../../lib/action-eq'

export function emptyMorse(): Morse {
  return {
    profile: {
      unilateral_tap: undefined,
      enable_flow_tap: undefined,
      mode: undefined,
      hold_timeout_ms: undefined,
      gap_timeout_ms: undefined,
      quick_tap_timeout_ms: undefined,
    },
    actions: [],
  }
}

export function emptyKeyGroup(): KeyGroup {
  return {
    builtin: { alpha: false, number: false, symbol: false, navigation: false, modifier: false, media: false, mouse: false, left_hand: false, right_hand: false },
    keys: [],
  }
}

function emptyState(): StateBits {
  return {
    modifiers: { ...NO_MODIFIERS },
    leds: { num_lock: false, caps_lock: false, scroll_lock: false, compose: false, kana: false },
    mouse: { button1: false, button2: false, button3: false, button4: false, button5: false, button6: false, button7: false, button8: false },
  }
}

export const ALL_LAYERS = 0xFFFFFFFF

export function emptyFork(): Fork {
  return {
    trigger: 'No',
    negative_output: 'No',
    positive_output: 'No',
    match_any: emptyState(),
    match_none: emptyState(),
    kept_modifiers: { ...NO_MODIFIERS },
    bindable: false,
    layers: ALL_LAYERS,
  }
}
