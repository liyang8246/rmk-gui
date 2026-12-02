import type { DeviceInfo, Rect, StenoKey } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import { isMatching, P } from 'ts-pattern'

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

const usbId = P.number.int().between(0, 0xFFFF)
const model = { vendor_id: usbId, product_id: usbId, manufacturer: P.string, product_name: P.string.regex(/\S/) }
const byte = P.number.int().between(0, 255)
const coordinate = P.number.finite()
const rect = { x: coordinate, y: coordinate, w: coordinate, h: coordinate }
const layoutPattern = {
  default_variant: byte,
  variants: P.array({
    name: P.string.optional(),
    keys: P.array({ row: byte, col: byte, rect, r: coordinate, rect2: P.union(rect, P.nullish).optional() }),
    encoders: P.array({ id: byte, x: coordinate, y: coordinate }),
  }),
}

interface BackupDevice {
  info: Pick<DeviceInfo, 'vendor_id' | 'product_id' | 'manufacturer' | 'product_name'>
  layout: P.infer<typeof layoutPattern>
}

export interface KeyboardBackup {
  device: BackupDevice
  config: KeyboardConfig
}

function hasPhysicalLayout(layout: BackupDevice['layout']): boolean {
  return !!layout.variants[layout.default_variant]
    && layout.variants.some(variant => variant.keys.length > 0 || variant.encoders.length > 0)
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
  const info = isMatching({ device: { info: model } }, parsed) ? parsed.device.info : null
  if (!info)
    throw new Error('The backup is missing keyboard model information. Use a backup with the vendor ID, product ID, manufacturer, and product name.')
  const layout = isMatching({ device: { layout: layoutPattern } }, parsed) ? parsed.device.layout : null
  if (!layout || !hasPhysicalLayout(layout))
    throw new Error('The backup is missing a physical layout mapping. Matrix dimensions alone cannot identify the layout.')
  for (const fork of config.forks) fork.layers ??= 0xFFFFFFFF
  return { device: { info, layout }, config }
}

function rectangle({ x, y, w, h }: Rect) {
  return [x, y, w, h]
}

function layoutMapping(layout: BackupDevice['layout']): string {
  // File ordering and editor pivots can differ while the same matrix addresses land on the same keys.
  const variants = layout.variants.map(({ keys, encoders }) => {
    const byCell = [...keys].sort((a, b) => a.row - b.row || a.col - b.col)
    const byId = [...encoders].sort((a, b) => a.id - b.id)
    return JSON.stringify([
      byCell.map(({ row, col, rect, r, rect2 }) => [row, col, rectangle(rect), r, rect2 && rectangle(rect2)]),
      byId.map(({ id, x, y }) => [id, x, y]),
    ])
  })
  return JSON.stringify([variants[layout.default_variant], variants.sort()])
}

export function describeBackupDevice({ info, layout }: BackupDevice): string {
  const name = `${info.manufacturer.trim()} ${info.product_name.trim()}`.trim()
  const ids = [info.vendor_id, info.product_id].map(id => id.toString(16).padStart(4, '0')).join(':')
  return `${name} (${ids}) · ${layout.variants[layout.default_variant]?.name || 'Unnamed layout'}`
}

export function backupTargetError(source: BackupDevice, target: BackupDevice): string | null {
  const saved = source.info
  const connected = target.info
  if (!connected.product_name.trim())
    return 'The connected keyboard did not report a product name, so its model cannot be verified.'
  if (saved.vendor_id !== connected.vendor_id || saved.product_id !== connected.product_id
    || saved.manufacturer.trim() !== connected.manufacturer.trim() || saved.product_name.trim() !== connected.product_name.trim()) {
    return `The backup is for a different keyboard model. Its source is ${describeBackupDevice(source)}. The connected keyboard is ${describeBackupDevice(target)}.`
  }
  if (!hasPhysicalLayout(target.layout))
    return 'The connected keyboard did not report a physical layout mapping, so this backup cannot be verified.'
  if (layoutMapping(source.layout) !== layoutMapping(target.layout))
    return 'The physical layout in the backup differs from the connected keyboard’s key or encoder mapping.'
  return null
}
