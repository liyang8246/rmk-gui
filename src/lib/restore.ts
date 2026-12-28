import type { Result } from 'neverthrow'
import type { Action, DeviceCapabilities, KeyAction, LayoutInfo, MacroOp } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import type { KeyboardBackup } from './backup'
import { err, ok } from 'neverthrow'
import { sameAction } from './action-eq'
import { matchBackupLayout } from './backup'
import { validateMacro } from './macro-validate'

function sameMacroOp(a: MacroOp, b: MacroOp): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if ('Tap' in a) return 'Tap' in b && sameAction(a.Tap, b.Tap)
  if ('Press' in a) return 'Press' in b && sameAction(a.Press, b.Press)
  if ('Release' in a) return 'Release' in b && sameAction(a.Release, b.Release)
  if ('Delay' in a) return 'Delay' in b && a.Delay === b.Delay
  if ('Char' in a) return 'Char' in b && a.Char === b.Char
  return false
}

interface RestorePlan extends Omit<KeyboardConfig, 'macros'> {
  macroWrites: { index: number, ops: MacroOp[] }[]
  notes: string[]
}

export function prepareRestore(
  backup: KeyboardBackup,
  layout: LayoutInfo,
  caps: DeviceCapabilities,
  current: KeyboardConfig,
  macroSize: (ops: MacroOp[]) => number,
): Result<RestorePlan, string> {
  const matched = matchBackupLayout(backup, layout, caps)
  if (matched.isErr()) return err(matched.error)
  const mapping = matched.value
  const { config } = backup
  const notes = new Set<string>()
  if (mapping.remapped) notes.add('Actions will follow their physical keys and encoders across the different wiring.')
  const layers = caps.num_layers
  if (config.keymap.length > layers) notes.add(layers === 1 ? 'Only layer 0 will be restored.' : `Only layers 0 through ${layers - 1} will be restored.`)
  if (config.keymap.length < layers) notes.add('Additional layers will have transparent keys and no encoder actions.')
  const defaultLayer = config.defaultLayer >= 0 && Number.isInteger(config.defaultLayer)
    && config.defaultLayer < Math.min(layers, config.keymap.length)
    ? config.defaultLayer
    : 0
  if (defaultLayer !== config.defaultLayer) notes.add('The saved default layer is unavailable. Layer 0 will be the default.')

  function slots<T>(name: string, saved: T[], live: T[], used: (slot: T) => boolean): T[] {
    const skipped = saved.slice(live.length).flatMap((slot, i) => used(slot) ? [i + live.length] : [])
    if (skipped.length) notes.add(`${name} slots outside the keyboard’s capacity will be skipped (${skipped.join(', ')}).`)
    if (live.slice(saved.length).some(used)) notes.add(`${name} slots absent from the backup will keep their current settings.`)
    return saved.slice(0, live.length)
  }

  const macros = slots('Macro', config.macros, current.macros, ops => ops.length > 0)
  const morses = slots('Morse', config.morses, current.morses, m => m.actions.length > 0 || Object.values(m.profile).some(v => v != null))
  const skippedMacros = new Set<number>()
  const skippedMorses = new Set<number>()
  function targetsRemovedLayer(value: Action): boolean {
    if (typeof value !== 'object') return false
    if ('LayerOn' in value) return value.LayerOn >= layers
    if ('LayerOff' in value) return value.LayerOff >= layers
    if ('LayerToggle' in value) return value.LayerToggle >= layers
    if ('LayerToggleOnly' in value) return value.LayerToggleOnly >= layers
    if ('OneShotLayer' in value) return value.OneShotLayer >= layers
    if ('DefaultLayer' in value) return value.DefaultLayer >= layers
    if ('PersistentDefaultLayer' in value) return value.PersistentDefaultLayer >= layers
    if ('LayerOnWithModifier' in value) return value.LayerOnWithModifier[0] >= layers
    return false
  }

  function action(value: Action): Action {
    if (targetsRemovedLayer(value)) {
      notes.add('Actions that switch to unavailable layers will be disabled.')
      return 'No'
    }
    if (typeof value === 'object' && 'TriggerMacro' in value && (value.TriggerMacro >= macros.length || skippedMacros.has(value.TriggerMacro))) {
      notes.add(`Actions that trigger unavailable macro ${value.TriggerMacro} will be disabled.`)
      return 'No'
    }
    return value
  }

  const sizes = current.macros.map(macroSize)
  let free = caps.macro_space_size - sizes.reduce((sum, bytes) => sum + bytes, 0)
  const changes: { index: number, ops: MacroOp[], growth: number }[] = []
  for (const [index, saved] of macros.entries()) {
    const invalid = validateMacro(saved)
    if (invalid) {
      notes.add(`Macro ${index} will be skipped. ${invalid}.`)
      skippedMacros.add(index)
      continue
    }
    const ops = saved.map((op): MacroOp => {
      if (typeof op === 'string') return op
      if ('Tap' in op) return { Tap: action(op.Tap) }
      if ('Press' in op) return { Press: action(op.Press) }
      if ('Release' in op) return { Release: action(op.Release) }
      return op
    })
    const live = current.macros[index]!
    if (live.length === ops.length && live.every((op, i) => sameMacroOp(op, ops[i]!))) continue
    if (!caps.macros_writable) {
      notes.add(`Macro ${index} will be skipped because this keyboard’s macros are read-only.`)
      skippedMacros.add(index)
      continue
    }
    changes.push({ index, ops, growth: macroSize(ops) - sizes[index]! })
  }
  // Free shared macro memory before growing other slots, in the same order the writes will run.
  const macroWrites: RestorePlan['macroWrites'] = []
  for (const change of changes.sort((a, b) => a.growth - b.growth)) {
    if (change.growth > free) {
      notes.add(`Macro ${change.index} will be skipped because it does not fit in macro memory.`)
      skippedMacros.add(change.index)
      continue
    }
    free -= change.growth
    macroWrites.push(change)
  }

  const fittedMorses = morses.map((morse, i) => {
    if (morse.actions.length > caps.max_patterns_per_key) {
      skippedMorses.add(i)
      notes.add(`Morse slot ${i} will be kept on the keyboard because the backup uses too many patterns.`)
      return current.morses[i]!
    }
    return { ...morse, actions: morse.actions.map(([pattern, output]): [number, Action] => [pattern, action(output)]) }
  })
  function missingMorse(index: number) {
    return index >= morses.length || skippedMorses.has(index)
  }

  function key(value: KeyAction): KeyAction {
    if (typeof value === 'string') return value
    if ('Single' in value) return action(value.Single) === value.Single ? value : 'No'
    if ('Tap' in value) return action(value.Tap) === value.Tap ? value : 'No'
    if ('Morse' in value) {
      if (!missingMorse(value.Morse)) return value
      notes.add(`Keys that use unavailable Morse slot ${value.Morse} will be disabled.`)
      return 'No'
    }
    const [tap, hold, profile] = value.TapHold
    const useDefault = profile !== 255 && missingMorse(profile) && (profile < config.morses.length || profile < current.morses.length)
    if (useDefault) notes.add(`Tap-hold keys using unavailable profile ${profile} will use the default timing.`)
    const fittedTap = action(tap)
    const fittedHold = action(hold)
    if (!useDefault && fittedTap === tap && fittedHold === hold) return value
    if (fittedTap === 'No' && fittedHold === 'No') return 'No'
    return { TapHold: [fittedTap, fittedHold, useDefault ? 255 : profile] }
  }

  const usedKeys = new Set(mapping.keys)
  const keymap = current.keymap.map((target, l) => {
    const saved = config.keymap[l]?.flat()
    if (saved?.some((k, i) => !usedKeys.has(i) && k !== 'No' && k !== 'Transparent'))
      notes.add('Actions at unmapped matrix positions will be skipped.')
    return target.map((row, r) => row.map((existing, c) => {
      if (!saved) return 'Transparent'
      const from = mapping.keys[r * caps.num_cols + c]
      return from === undefined ? existing : key(saved[from]!)
    }))
  })
  const usedEncoders = new Set(mapping.encoders)
  for (const [i, turns] of config.encoders.entries()) {
    if (!usedEncoders.has(i) && turns.slice(0, layers).some(e => e.clockwise !== 'No' || e.counter_clockwise !== 'No'))
      notes.add(`Encoder ${i} has no corresponding target and will be skipped.`)
  }
  const encoders = current.encoders.map((target, i) =>
    target.map((existing, l) => {
      if (l >= config.keymap.length) return { clockwise: 'No' as const, counter_clockwise: 'No' as const }
      const from = mapping.encoders[i]
      if (from === undefined) return existing
      const turn = config.encoders[from]![l]
      return { clockwise: key(turn?.clockwise ?? 'No'), counter_clockwise: key(turn?.counter_clockwise ?? 'No') }
    }))
  const combos = slots('Combo', config.combos, current.combos, c => c.actions.length > 0 || c.output !== 'No')
    .map((combo, i) => {
      if (combo.actions.length > caps.max_combo_keys) {
        notes.add(`Combo ${i} will keep its current setting. It needs ${combo.actions.length} triggers and the keyboard supports ${caps.max_combo_keys}.`)
        return current.combos[i]!
      }
      if (combo.layer != null && combo.layer >= layers) {
        notes.add(`Combo ${i} will keep its current setting because it uses unavailable layer ${combo.layer}.`)
        return current.combos[i]!
      }
      const actions = combo.actions.map(key)
      const output = key(combo.output)
      if (actions.includes('No') || (output === 'No' && combo.output !== 'No')) {
        notes.add(`Combo ${i} will be disabled because it uses an unavailable action.`)
        return { actions: [], output: 'No' as const, layer: undefined }
      }
      return { ...combo, actions, output }
    })
  const forks = slots('Fork', config.forks, current.forks, f => f.trigger !== 'No' || f.negative_output !== 'No' || f.positive_output !== 'No')
    .map(f => ({ ...f, trigger: key(f.trigger), negative_output: key(f.negative_output), positive_output: key(f.positive_output) }))
  return ok({ keymap, defaultLayer, encoders, combos, morses: fittedMorses, forks, macroWrites, behavior: config.behavior, notes: [...notes] })
}
