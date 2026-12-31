import type { KeyAction } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'

// Rule triggers only match a key, so they never run with the profile they carry.
export function* configBindings(config: KeyboardConfig): Generator<[action: KeyAction, location: string]> {
  for (const [layer, rows] of config.keymap.entries()) {
    for (const action of rows.flat()) yield [action, `Layer ${layer}`]
  }
  for (const [encoder, layers] of config.encoders.entries()) {
    for (const [layer, binding] of layers.entries()) {
      yield [binding.clockwise, `Encoder ${encoder} CW · Layer ${layer}`]
      yield [binding.counter_clockwise, `Encoder ${encoder} CCW · Layer ${layer}`]
    }
  }
  for (const [i, combo] of config.combos.entries()) yield [combo.output, `Combo ${i}`]
  for (const [i, fork] of config.forks.entries()) {
    yield [fork.positive_output, `Fork ${i} matched`]
    yield [fork.negative_output, `Fork ${i} otherwise`]
  }
}
