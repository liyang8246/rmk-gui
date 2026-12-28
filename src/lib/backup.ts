import type { Result } from 'neverthrow'
import type { DeviceCapabilities, LayoutInfo, Rect, StenoKey } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import { err, ok } from 'neverthrow'
import { matrixVariant } from './layout'

// Rynk 0.2 backups stored the Plover HID chart index wherever a Steno action appeared.
const LEGACY_STENO_KEYS: readonly StenoKey[] = [
  'S1',
  'T',
  'K',
  'P',
  'W',
  'H',
  'R',
  'A',
  'O',
  'STAR1',
  'RE',
  'RU',
  'RF',
  'RR',
  'RP',
  'RB',
  'RL',
  'RG',
  'RT',
  'RS',
  'RD',
  'RZ',
  'NUM1',
  'S2',
  'STAR2',
  'STAR3',
  'STAR4',
  'NUM2',
  'NUM3',
  'NUM4',
  'NUM5',
  'NUM6',
  'NUM7',
  'NUM8',
  'NUM9',
  'NUMA',
  'NUMB',
  'NUMC',
  'X1',
  'X2',
  'X3',
  'X4',
  'X5',
  'X6',
  'X7',
  'X8',
  'X9',
  'X10',
  'X11',
  'X12',
  'X13',
  'X14',
  'X15',
  'X16',
  'X17',
  'X18',
  'X19',
  'X20',
  'X21',
  'X22',
  'X23',
  'X24',
  'X25',
  'X26',
]

function isConfigShaped(v: unknown): v is KeyboardConfig {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  return Array.isArray(c.keymap) && Array.isArray(c.combos)
    && Array.isArray(c.macros) && Array.isArray(c.morses)
    && Array.isArray(c.forks) && Array.isArray(c.encoders)
    && typeof c.defaultLayer === 'number'
    && typeof c.behavior === 'object' && c.behavior !== null
}

interface BackupVariant {
  keys: { row: number, col: number, rect: Rect, r: number, rect2?: Rect | null }[]
  encoders: { id: number, x: number, y: number }[]
}

interface BackupLayout {
  variants: BackupVariant[]
}

function isByte(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 255
}

function isCoord(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function isRect(v: unknown): v is Rect {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return isCoord(r.x) && isCoord(r.y) && isCoord(r.w) && isCoord(r.h)
}

function isBackupLayout(v: unknown): v is BackupLayout {
  if (typeof v !== 'object' || v === null) return false
  const variants = (v as Record<string, unknown>).variants
  if (!Array.isArray(variants)) return false
  return variants.every((variant) => {
    if (typeof variant !== 'object' || variant === null) return false
    const { keys, encoders } = variant as Record<string, unknown>
    if (!Array.isArray(keys) || !Array.isArray(encoders)) return false
    return keys.every((k) => {
      if (typeof k !== 'object' || k === null) return false
      const key = k as Record<string, unknown>
      return isByte(key.row) && isByte(key.col) && isRect(key.rect) && isCoord(key.r)
        && (key.rect2 === undefined || key.rect2 === null || isRect(key.rect2))
    }) && encoders.every((e) => {
      if (typeof e !== 'object' || e === null) return false
      const enc = e as Record<string, unknown>
      return isByte(enc.id) && isCoord(enc.x) && isCoord(enc.y)
    })
  })
}

export interface KeyboardBackup {
  layout?: BackupLayout
  config: KeyboardConfig
}

export function parseBackup(text: string): KeyboardBackup {
  const parsed: unknown = JSON.parse(text, (key, value: unknown) => {
    if (key === 'Steno' && typeof value === 'number') {
      const steno = LEGACY_STENO_KEYS[value]
      if (steno === undefined) throw new RangeError(`Unknown steno key index ${value}`)
      return steno
    }
    return value
  })
  const config = parsed && typeof parsed === 'object' && 'config' in parsed ? parsed.config : parsed
  if (!isConfigShaped(config)) throw new Error('The file is missing the configuration tables.')
  const rawDevice = parsed && typeof parsed === 'object' && 'device' in parsed ? (parsed as Record<string, unknown>).device : undefined
  const rawLayout = rawDevice && typeof rawDevice === 'object' && 'layout' in rawDevice
    ? (rawDevice as Record<string, unknown>).layout ?? undefined
    : undefined
  if (rawLayout !== undefined && !isBackupLayout(rawLayout)) throw new Error('The backup contains an incomplete layout mapping.')
  for (const fork of config.forks) fork.layers ??= 0xFFFFFFFF
  return { layout: rawLayout, config }
}

// Comparing offsets at 0.00001 key units removes rounding noise from translated firmware f32 coordinates.
function offset(value: number, origin: number) {
  return Math.round((value - origin) * 100_000)
}

function rectangle({ x, y, w, h }: Rect, originX: number, originY: number) {
  return [offset(x, originX), offset(y, originY), w, h]
}

type Placement = [shape: string, address: number]

interface LayoutMapping {
  keys: (number | undefined)[]
  encoders: (number | undefined)[]
  remapped: boolean
}

function placements(variants: BackupVariant[], cols: number, cells: number): Placement[][] {
  return variants.map(({ keys, encoders }) => {
    const centers = [...keys.map(k => k.rect), ...encoders]
    const originX = Math.min(...centers.map(p => p.x))
    const originY = Math.min(...centers.map(p => p.y))
    return [
      ...keys.map(({ row, col, rect, r, rect2 }): Placement => [
        JSON.stringify([rectangle(rect, originX, originY), r, rect2 && rectangle(rect2, originX, originY)]),
        row * cols + col,
      ]),
      ...encoders.map(({ id, x, y }): Placement => [JSON.stringify([offset(x, originX), offset(y, originY)]), cells + id]),
    ]
  })
}

function addressesByLocation(variants: Placement[][], shapes: Map<string, number>) {
  const locations = new Map<number, Set<string>>()
  for (const inputs of variants) {
    const shape = JSON.stringify(inputs.map(([position]) => position).sort())
    const variant = shapes.get(shape) ?? shapes.size
    shapes.set(shape, variant)
    for (const [position, address] of inputs) {
      const sites = locations.get(address) ?? new Set<string>()
      sites.add(`${variant}:${position}`)
      locations.set(address, sites)
    }
  }
  const groups = new Map<string, number[]>()
  for (const [address, sites] of locations) {
    const signature = JSON.stringify([...sites].sort())
    const group = groups.get(signature) ?? []
    group.push(address)
    groups.set(signature, group)
  }
  return groups
}

function wiring(variants: Placement[][], translate: (address: number) => number | undefined) {
  const arrangements = variants.map(inputs => JSON.stringify(inputs.map(([shape, id]) => [shape, translate(id)]).sort()))
  return JSON.stringify([...new Set(arrangements)].sort())
}

export function matchBackupLayout({ layout, config }: KeyboardBackup, target: LayoutInfo, caps: DeviceCapabilities): Result<LayoutMapping, string> {
  const rows = config.keymap[0]?.length
  const cols = config.keymap[0]?.[0]?.length
  if (!rows || !cols || config.keymap.slice(0, caps.num_layers).some(layer => !Array.isArray(layer) || layer.length !== rows
    || layer.some(row => !Array.isArray(row) || row.length !== cols))) {
    return err('The backup has an incomplete key matrix.')
  }
  const source = layout?.variants ?? []
  const matrixOnly = !source.length || !target.variants.length
  if (matrixOnly && (rows !== caps.num_rows || cols !== caps.num_cols || config.encoders.length !== caps.num_encoders))
    return err('The matrix layouts differ in row, column, or encoder count.')

  const sourceCells = rows * cols
  const targetCells = caps.num_rows * caps.num_cols
  function sameAddress(to: number) {
    if (to >= targetCells) {
      const id = to - targetCells
      return id < config.encoders.length ? sourceCells + id : undefined
    }
    const row = Math.floor(to / caps.num_cols)
    const col = to % caps.num_cols
    return row < rows && col < cols ? row * cols + col : undefined
  }
  const pairs = new Map<number, number>()
  if (source.length || target.variants.length) {
    if (source.some(v => v.keys.some(k => k.row >= rows || k.col >= cols) || v.encoders.some(e => e.id >= config.encoders.length)))
      return err('The backup is missing a key or encoder referenced by its layout.')
    if (target.variants.some(v => v.keys.some(k => k.row >= caps.num_rows || k.col >= caps.num_cols) || v.encoders.some(e => e.id >= caps.num_encoders)))
      return err('The keyboard layout refers to a key or encoder outside its configuration.')
    const from = placements(source.length ? source : [matrixVariant(caps)], cols, sourceCells)
    const to = placements(target.variants.length ? target.variants : [matrixVariant(caps)], caps.num_cols, targetCells)
    const mismatch = 'The backup and keyboard have different key or encoder layouts.'
    if (!to.some(inputs => inputs.length)) return err('The keyboard layout has no mapped keys or encoders.')
    const saved = wiring(from, id => id)
    if (wiring(to, sameAddress) !== saved) {
      if (matrixOnly) return err('Both keyboards need a matching physical layout to remap key or encoder addresses.')
      const shapes = new Map<string, number>()
      const sources = addressesByLocation(from, shapes)
      const targets = addressesByLocation(to, shapes)
      if (sources.size !== targets.size) return err(mismatch)
      for (const [location, targetsHere] of targets) {
        const candidates = sources.get(location)
        if (!candidates || candidates.length !== targetsHere.length) return err(mismatch)
        for (const address of targetsHere) {
          const original = candidates.length === 1 ? candidates[0] : sameAddress(address)
          if (original === undefined || !candidates.includes(original)) return err('The layout has ambiguous physical positions and cannot be remapped.')
          pairs.set(address, original)
        }
      }
      // Variants can share an outline while assigning different switches to the same positions.
      if (wiring(to, id => pairs.get(id)) !== saved) return err(mismatch)
    }
  }

  const keysMoved = [...pairs].some(([to, from]) => to < targetCells && sameAddress(to) !== from)
  const encodersMoved = [...pairs].some(([to, from]) => to >= targetCells && sameAddress(to) !== from)
  // With different wiring, an unlisted input has no physical position to match.
  const keys = Array.from({ length: targetCells }, (_, i) => pairs.get(i) ?? (keysMoved ? undefined : sameAddress(i)))
  const encoders = Array.from({ length: caps.num_encoders }, (_, i) => {
    const from = pairs.get(targetCells + i)
    if (from !== undefined) return from - sourceCells
    return !encodersMoved && i < config.encoders.length ? i : undefined
  })
  return ok({ keys, encoders, remapped: keysMoved || encodersMoved })
}
