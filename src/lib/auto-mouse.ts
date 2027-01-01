import type { AutoMouseLayer } from '../rynk'
import { isKeyGroup, isUint } from './key-groups'

export const MAX_TIMEOUT_MS = 0xFFFFFFFF

export function sameDevice(a: AutoMouseLayer, b: AutoMouseLayer): boolean {
  return (a.device_id ?? null) === (b.device_id ?? null)
}

export function isAutoMouseLayer(v: unknown): v is AutoMouseLayer {
  if (typeof v !== 'object' || v === null) return false
  const entry = v as Partial<AutoMouseLayer>
  return (entry.device_id == null || isUint(entry.device_id, 255))
    && isUint(entry.target_layer, 255)
    && isUint(entry.timeout_ms, MAX_TIMEOUT_MS, 1)
    && isUint(entry.threshold, 65535, 1)
    && typeof entry.deactivate_on_key === 'boolean'
    && typeof entry.reset_timeout_on_key === 'boolean'
    && isKeyGroup(entry.deactivate_except)
}
