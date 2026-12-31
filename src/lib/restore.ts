import type { Result } from 'neverthrow'
import type { Action, AutoMouseLayer, DeviceCapabilities, KeyAction, KeyGroup, KeyGroupItem, LayoutInfo, MacroOp, StickyProfile } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import type { KeyboardBackup } from './backup'
import { err, ok } from 'neverthrow'
import { ALL_LAYERS, emptyFork } from '../stores/keyboard/slots'
import { DEFAULT_STICKY_PROFILE, sameAction, sameTrigger } from './action-eq'
import { matchBackupLayout, STENO_WARNING } from './backup'
import { keyGroupRoom } from './key-groups'
import { validateMacro } from './macro-validate'
import { DEFAULT_PROFILE } from './morse-profiles'
import { emptyForkSlot } from './rule-slots'
import { stickyProfile } from './sticky'
import { wirelessKeys } from './wireless-keys'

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

type KeyGroupWrite = { index: number, profile: StickyProfile } | { index: number, entry: AutoMouseLayer }

interface RestorePlan extends Omit<KeyboardConfig, 'autoMouseLayers' | 'macros' | 'stickyDefault' | 'stickyProfiles'> {
  macroWrites: { index: number, ops: MacroOp[] }[]
  keyGroupWrites: KeyGroupWrite[]
  notes: string[]
}

export async function prepareRestore(
  backup: KeyboardBackup,
  layout: LayoutInfo,
  caps: DeviceCapabilities,
  profileIds: readonly number[],
  readCurrent: () => KeyboardConfig | Promise<KeyboardConfig>,
  macroSize: (ops: MacroOp[]) => number,
): Promise<Result<RestorePlan, string>> {
  const matched = matchBackupLayout(backup, layout, caps)
  if (matched.isErr()) return err(matched.error)
  const mapping = matched.value
  const current = await readCurrent()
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
    if (value === 'TriLayerLower') return layers <= 1
    if (value === 'TriLayerUpper') return layers <= 2
    if (typeof value !== 'object') return false
    if ('LayerOn' in value) return value.LayerOn >= layers
    if ('LayerOff' in value) return value.LayerOff >= layers
    if ('LayerToggle' in value) return value.LayerToggle >= layers
    if ('LayerToggleOnly' in value) return value.LayerToggleOnly >= layers
    if ('DefaultLayer' in value) return value.DefaultLayer >= layers
    if ('PersistentDefaultLayer' in value) return value.PersistentDefaultLayer >= layers
    if ('LayerOnWithModifier' in value) return value.LayerOnWithModifier[0] >= layers
    return false
  }

  const wireActions: MacroOp[] = []
  let invalidKey = false
  const sourceKeys = wirelessKeys(backup.wireless)
  const targetKeys = wirelessKeys(caps)
  function action(value: Action): Action {
    if (typeof value === 'object' && ('OneShotLayer' in value || 'OneShotModifier' in value || 'OneShotKey' in value)) {
      notes.add('One-shot actions inside tap-hold, Morse, and macro slots are no longer supported and will be disabled.')
      return 'No'
    }
    wireActions.push({ Tap: value })
    if (typeof value === 'object' && 'Steno' in value) notes.add(STENO_WARNING)
    if (typeof value === 'object' && 'User' in value) {
      const source = sourceKeys.find(k => k.id === value.User)
      if (!source && !targetKeys.some(k => k.id === value.User)) return value
      if (source && backup.wireless) {
        // Profile slots are absolute. Commands start immediately after the last slot.
        const offset = source.id - backup.wireless.num_ble_profiles
        const id = offset < 0 ? source.id : caps.num_ble_profiles + offset
        if ((offset >= 0 || id < caps.num_ble_profiles) && targetKeys.some(k => k.id === id)) {
          if (id === source.id) return value
          notes.add('Bluetooth controls will be remapped to the keyboard’s profile count.')
          return { User: id }
        }
      }
      notes.add(`${source?.label ?? `User ${value.User}`} cannot be matched on this keyboard and will be disabled.`)
      return 'No'
    }
    if (targetsRemovedLayer(value)) {
      notes.add('Actions that switch to unavailable layers will be disabled.')
      return 'No'
    }
    if (!caps.storage_enabled && typeof value === 'object') {
      if ('PersistentDefaultLayer' in value) {
        notes.add('Persistent default layer keys will select the layer until the next restart.')
        return { DefaultLayer: value.PersistentDefaultLayer }
      }
      if ('KeyboardControl' in value && value.KeyboardControl === 'ClearEeprom') {
        notes.add('Clear EEPROM keys will be disabled because this keyboard has no storage.')
        return 'No'
      }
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
    const invalid = validateMacro(saved, macros, index)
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
  // Prefer shrinking writes, but keep the live call graph acyclic after each write.
  const macroWrites: RestorePlan['macroWrites'] = []
  const restored = current.macros.slice()
  changes.sort((a, b) => a.growth - b.growth)
  while (changes.length && changes[0]!.growth <= free) {
    const next = changes.findIndex(({ index, ops, growth }) => growth <= free && !validateMacro(ops, restored, index))
    if (next < 0) return err('Cannot restore these macros without a temporary loop. Clear the affected slots first.')
    const change = changes.splice(next, 1)[0]!
    free -= change.growth
    restored[change.index] = change.ops
    macroWrites.push(change)
  }
  for (const { index } of changes) {
    notes.add(`Macro ${index} will be skipped because it does not fit in macro memory.`)
    skippedMacros.add(index)
  }

  // A skipped callee would run an unrelated macro already on the keyboard.
  if (skippedMacros.size) {
    for (const [index, ops] of macros.entries()) {
      if (skippedMacros.has(index)) continue
      const error = validateMacro(ops, macros, index, skippedMacros)
      if (error) return err(`Cannot restore macro ${index}. ${error}.`)
    }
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
    if (value === 'No' || value === 'Transparent') return value
    if (typeof value !== 'object' || !value || Object.keys(value).length !== 1) {
      invalidKey = true
      return 'No'
    }
    if ('Single' in value || 'Tap' in value) {
      const original = 'Single' in value ? value.Single : value.Tap
      const fitted = action(original)
      if (fitted === original) return value
      if (fitted === 'No') return 'No'
      return 'Single' in value ? { Single: fitted } : { Tap: fitted }
    }
    if ('Morse' in value) {
      if (!Number.isInteger(value.Morse) || value.Morse < 0) invalidKey = true
      if (!missingMorse(value.Morse)) return value
      notes.add(`Keys that use unavailable Morse slot ${value.Morse} will be disabled.`)
      return 'No'
    }
    if ('Sticky' in value) {
      const [held, profile] = value.Sticky
      if (!Number.isInteger(profile) || profile < 0 || profile > 255) invalidKey = true
      if (profile !== DEFAULT_STICKY_PROFILE) {
        if (profile >= caps.max_sticky_profiles)
          notes.add(`Sticky profile ${profile} is unavailable. Keys that use it will use the default profile.`)
        else if (!config.stickyProfiles?.[profile])
          notes.add(`Sticky profile ${profile} is not included in the backup and will keep its current settings.`)
      }
      const fitted = action(held)
      if (fitted === held) return value
      return fitted === 'No' ? 'No' : { Sticky: [fitted, profile] }
    }
    const [tap, hold, profile] = value.TapHold
    if (!Number.isInteger(profile) || profile < 0 || profile > 255) invalidKey = true
    if (profile !== DEFAULT_PROFILE && !profileIds.includes(profile))
      notes.add(`Tap-hold profile ${profile} is compiled into firmware. Its timing may differ or fall back to the default.`)
    const fittedTap = action(tap)
    const fittedHold = action(hold)
    if (fittedTap === tap && fittedHold === hold) return value
    if (fittedTap === 'No' && fittedHold === 'No') return 'No'
    return { TapHold: [fittedTap, fittedHold, profile] }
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
      if (actions.some((a, index) => typeof a === 'string' || actions.slice(0, index).some(b => sameTrigger(a, b)))
        || output === 'Transparent' || (output === 'No' && combo.output !== 'No')) {
        notes.add(`Combo ${i} will be disabled because it uses an unavailable action or duplicate trigger.`)
        return { actions: [], output: 'No' as const, layer: undefined }
      }
      return { ...combo, actions, output }
    })
  const forks = slots('Fork', config.forks, current.forks, f => !emptyForkSlot(f))
    .map((f, i) => {
      if (emptyForkSlot(f)) return f
      const trigger = key(f.trigger)
      const positive = key(f.positive_output)
      const negative = key(f.negative_output)
      if (trigger === 'No' && f.trigger === 'No')
        notes.add(`Fork ${i} has an unset trigger. It will be kept and may match disabled keys.`)
      if (trigger === 'Transparent' || (trigger === 'No' && f.trigger !== 'No') || (positive === 'No' && f.positive_output !== 'No') || (negative === 'No' && f.negative_output !== 'No')) {
        notes.add(`Fork ${i} will be disabled because its trigger or output is unavailable.`)
        return emptyFork()
      }
      const mask = f.layers === ALL_LAYERS || layers >= 32 ? f.layers : (f.layers & (2 ** layers - 1)) >>> 0
      if (mask !== f.layers) {
        if (!mask) {
          notes.add(`Fork ${i} will keep its current setting because all its layers are unavailable.`)
          return current.forks[i]!
        }
        notes.add(`Fork ${i} will only apply on available layers.`)
      }
      return { ...f, layers: mask, trigger, negative_output: negative, positive_output: positive }
    })

  const savedCols = config.keymap[0]![0]!.length
  function groupItem(item: KeyGroupItem): KeyGroupItem | undefined {
    if ('Action' in item) {
      const fitted = action(item.Action)
      return fitted === 'No' ? undefined : { Action: fitted }
    }
    const { row, col } = item.Pos
    const target = col < savedCols ? mapping.keys.indexOf(row * savedCols + col) : -1
    if (target >= 0) return { Pos: { row: Math.floor(target / caps.num_cols), col: target % caps.num_cols } }
    notes.add('Sticky and auto mouse key lists will skip unmapped matrix positions.')
  }

  const groupPlans: { before: KeyGroup, saved: KeyGroup, write: (group: KeyGroup) => KeyGroupWrite }[] = []
  const savedDefault = config.stickyDefault
    ?? (config.oneShotTimeout === undefined ? undefined : { ...current.stickyDefault, wait_timeout_ms: config.oneShotTimeout })
  for (const [index, saved] of [[DEFAULT_STICKY_PROFILE, savedDefault], ...current.stickyProfiles.map((_, i) => [i, config.stickyProfiles?.[i]] as const)] as const) {
    if (!saved) continue
    const before = stickyProfile(current, index)!.ignore
    // The live group already uses this keyboard's positions.
    const keys = saved.ignore === before ? before.keys : saved.ignore.keys.map(groupItem).filter(item => item !== undefined)
    groupPlans.push({ before, saved: { ...saved.ignore, keys }, write: ignore => ({ index, profile: { ...saved, ignore } }) })
  }
  const autoMouseLayers = config.autoMouseLayers && slots('Auto mouse', config.autoMouseLayers, current.autoMouseLayers, () => true)
  for (const [index, saved] of autoMouseLayers?.entries() ?? []) {
    if (saved.target_layer >= layers) {
      notes.add(`Auto mouse ${index} will keep its current setting because it uses unavailable layer ${saved.target_layer}.`)
      continue
    }
    const keys = saved.deactivate_except.keys.map(groupItem).filter(item => item !== undefined)
    groupPlans.push({
      before: current.autoMouseLayers[index]!.deactivate_except,
      saved: { ...saved.deactivate_except, keys },
      write: deactivate_except => ({ index, entry: { ...saved, deactivate_except } }),
    })
  }
  let room = groupPlans.reduce((sum, { before }) => sum + before.keys.length, keyGroupRoom(current, caps))
  const keyGroupWrites = groupPlans.map(({ before, saved, write }) => {
    const keys = saved.keys.slice(0, Math.max(0, Math.min(caps.max_key_group_items, room)))
    if (keys.length < saved.keys.length) notes.add('Sticky and auto mouse key lists will be shortened because the keyboard has no room for them.')
    room -= keys.length
    return { growth: keys.length - before.keys.length, write: write({ ...saved, keys }) }
  // Free shared entries before other groups need them.
  }).sort((a, b) => a.growth - b.growth).map(({ write }) => write)
  if (invalidKey) return err('The backup contains an invalid key action.')
  try {
    // The local WASM macro encoder uses the same Action decoder as the write endpoints.
    macroSize(wireActions)
  }
  catch {
    return err('The backup contains an action this version of RMK GUI cannot read.')
  }
  return ok({ keymap, defaultLayer, encoders, combos, morses: fittedMorses, forks, macroWrites, behavior: config.behavior, keyGroupWrites, notes: [...notes] })
}
