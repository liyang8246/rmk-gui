import type { MacroOp } from '../rynk'

export const MAX_DELAY_MS = 65535
export const MACRO_TEXT_HINT = 'Use English letters, numbers or basic punctuation.'

export function validateMacro(ops: readonly MacroOp[], macros: readonly MacroOp[][] = [], slot = -1, unavailable?: ReadonlySet<number>): string | null {
  const checked = new Set<number>()
  const visiting = new Set<number>()
  function validate(ops: readonly MacroOp[], index: number): string | null {
    if (visiting.has(index)) return 'A macro cannot trigger itself'
    if (checked.has(index)) return null
    visiting.add(index)
    if (!Array.isArray(ops)) return 'Invalid macro operation'
    let paused = false
    for (const op of ops) {
      if (op === 'PauseForRelease') {
        if (paused) return 'A macro can wait for release only once'
        paused = true
      }
      else if (typeof op !== 'object' || op === null) {
        return 'Invalid macro operation'
      }
      else if ('Char' in op) {
        if (!Number.isInteger(op.Char) || op.Char < 0 || op.Char > 127) return MACRO_TEXT_HINT
      }
      else if ('Delay' in op) {
        if (!Number.isInteger(op.Delay) || op.Delay < 0 || op.Delay > MAX_DELAY_MS) return 'Delay must be between 0 and 65535 ms'
      }
      else {
        const action = 'Tap' in op ? op.Tap : 'Press' in op ? op.Press : 'Release' in op ? op.Release : null
        if (action == null) return 'Invalid macro operation'
        if (typeof action === 'object' && 'TriggerMacro' in action) {
          const target = action.TriggerMacro
          const nested = macros[target]
          if (!nested || unavailable?.has(target)) return `Macro ${target} is unavailable`
          const error = validate(nested, target)
          if (error) return error
        }
      }
    }
    visiting.delete(index)
    checked.add(index)
    return null
  }
  return validate(ops, slot)
}
