import type { Action, BuiltinKeyGroup, DeviceCapabilities, KeyGroup, KeyGroupItem } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import { sameAction } from './action-eq'

export const KEY_GROUPS: readonly (readonly [keyof BuiltinKeyGroup, string])[] = [
  ['alpha', 'Letters'],
  ['number', 'Numbers'],
  ['symbol', 'Symbols'],
  ['navigation', 'Navigation'],
  ['modifier', 'Modifiers'],
  ['media', 'Media'],
  ['mouse', 'Mouse'],
  ['left_hand', 'Left hand'],
  ['right_hand', 'Right hand'],
]

type GroupConfig = Pick<KeyboardConfig, 'keyGroupReserved' | 'stickyDefault' | 'stickyProfiles'>
type GroupLimits = Pick<DeviceCapabilities, 'key_group_pool_size' | 'max_key_group_items'>

export function stickyGroupEntries({ stickyDefault, stickyProfiles }: Pick<GroupConfig, 'stickyDefault' | 'stickyProfiles'>): number {
  return [stickyDefault, ...stickyProfiles].reduce((sum, { ignore }) => sum + ignore.keys.length, 0)
}

export function keyGroupRoom(config: GroupConfig, limits: GroupLimits): number {
  return limits.key_group_pool_size - config.keyGroupReserved - stickyGroupEntries(config)
}

export function keyGroupFits(config: GroupConfig, limits: GroupLimits, before: KeyGroup, next: KeyGroup): boolean {
  const growth = next.keys.length - before.keys.length
  return growth <= 0 || (next.keys.length <= limits.max_key_group_items && growth <= keyGroupRoom(config, limits))
}

export function sameGroupItem(a: KeyGroupItem, b: KeyGroupItem): boolean {
  if ('Pos' in a) return 'Pos' in b && a.Pos.row === b.Pos.row && a.Pos.col === b.Pos.col
  return 'Action' in b && sameAction(a.Action, b.Action)
}

function isGroupItem(v: unknown): v is KeyGroupItem {
  if (typeof v !== 'object' || v === null) return false
  if ('Action' in v) return (v.Action as Action | null) != null
  if (!('Pos' in v)) return false
  const { row, col } = (v.Pos ?? {}) as Record<string, unknown>
  return isUint(row, 255) && isUint(col, 255)
}

export function isKeyGroup(v: unknown): v is KeyGroup {
  const group = v as Partial<KeyGroup> | null | undefined
  return KEY_GROUPS.every(([name]) => typeof group?.builtin?.[name] === 'boolean')
    && Array.isArray(group?.keys) && group.keys.every(isGroupItem)
}

export function isUint(v: unknown, max: number, min = 0): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}
