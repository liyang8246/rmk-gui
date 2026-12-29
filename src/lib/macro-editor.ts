import type { Action, MacroOp } from '../rynk'

export type StepKind = Exclude<MacroStep['kind'], 'control'>
export type MacroStep
  = | { kind: 'tap' | 'press' | 'release', action: Action }
    | { kind: 'text', value: string }
    | { kind: 'control', code: number }
    | { kind: 'delay', ms: number }
    | { kind: 'pause' }

export { MACRO_TEXT_HINT, MAX_DELAY_MS, validateMacro } from './macro-validate'

export function toSteps(ops: readonly MacroOp[]): MacroStep[] {
  const steps: MacroStep[] = []
  for (const op of ops) {
    if (op === 'PauseForRelease') {
      steps.push({ kind: 'pause' })
    }
    else if ('Char' in op) {
      if (op.Char < 32 || op.Char === 127) {
        steps.push({ kind: 'control', code: op.Char })
        continue
      }
      const last = steps[steps.length - 1]
      const char = String.fromCharCode(op.Char)
      if (last?.kind === 'text') last.value += char
      else steps.push({ kind: 'text', value: char })
    }
    else if ('Delay' in op) {
      steps.push({ kind: 'delay', ms: op.Delay })
    }
    else if ('Tap' in op) {
      steps.push({ kind: 'tap', action: op.Tap })
    }
    else if ('Press' in op) {
      steps.push({ kind: 'press', action: op.Press })
    }
    else {
      steps.push({ kind: 'release', action: op.Release })
    }
  }
  return steps
}

export function fromSteps(steps: readonly MacroStep[]): MacroOp[] {
  return steps.flatMap((step): MacroOp[] => {
    switch (step.kind) {
      case 'tap': return [{ Tap: step.action }]
      case 'press': return [{ Press: step.action }]
      case 'release': return [{ Release: step.action }]
      case 'text': return [...step.value].map(c => ({ Char: c.codePointAt(0)! }))
      case 'control': return [{ Char: step.code }]
      case 'delay': return [{ Delay: step.ms }]
      case 'pause': return ['PauseForRelease']
      default: throw new Error('Invalid macro step')
    }
  })
}

/// Content keys survive the rebuild every write causes, so a moved row keeps its DOM node.
export function stepKeys(steps: readonly MacroStep[]): string[] {
  const seen = new Map<string, number>()
  return steps.map((step) => {
    const content = JSON.stringify(step)
    const n = seen.get(content) ?? 0
    seen.set(content, n + 1)
    return `${content}#${n}`
  })
}

/// `to` is an insertion index into the original list, so `steps.length` means "move to the end".
export function moveStep<T>(steps: readonly T[], from: number, to: number): T[] {
  const next = [...steps]
  const [step] = next.splice(from, 1)
  if (step === undefined) return next
  next.splice(to > from ? to - 1 : to, 0, step)
  return next
}
