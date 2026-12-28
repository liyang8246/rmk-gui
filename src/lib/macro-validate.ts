import type { MacroOp } from '../rynk'

export const MAX_DELAY_MS = 65535
export const MACRO_TEXT_HINT = 'Use English letters, numbers or basic punctuation.'

export function validateMacro(ops: readonly MacroOp[]): string | null {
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
      if (action === null) return 'Invalid macro operation'
      if (typeof action === 'object' && 'TriggerMacro' in action) return 'A macro cannot trigger another macro'
    }
  }
  return null
}
