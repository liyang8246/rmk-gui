import type { BatteryStatus, ConnectionType } from '../rynk'
import type { KeyboardDevice, KeyboardStatus } from '../stores/keyboard/types'
import { activeConnection } from '../rynk/core'
import { renderVariants } from './layout'

export interface BatteryCell {
  label: string
  /// null when the device reports no level, which is not the same as 0%.
  level: number | null
  charging: boolean
}

function cell(label: string, battery: BatteryStatus): BatteryCell {
  if (battery === 'Unavailable') return { label, level: null, charging: false }
  const b = battery.Available
  return {
    label,
    level: b.level ?? null,
    charging: b.charge_state === 'Charging',
  }
}

export function batteryCells(status: KeyboardStatus | null): BatteryCell[] {
  if (!status) return []
  const peripherals = status.peripheralStatus
  if (peripherals.length === 0) {
    const only = cell('', status.batteryStatus)
    return only.level === null ? [] : [only]
  }
  return [
    cell('Central', status.batteryStatus),
    ...peripherals.map((p, i) => cell(peripherals.length > 1 ? `Peripheral ${i + 1}` : 'Peripheral', p.connected ? p.battery : 'Unavailable')),
  ].filter(c => c.level !== null)
}

export function activeOutput(status: KeyboardStatus | null): ConnectionType | null {
  return status ? activeConnection(status.connectionStatus) ?? null : null
}

export function outputLabel(type: ConnectionType | null): 'USB' | 'BLE' | '—' {
  if (type === null) return '—'
  return type === 'Ble' ? 'BLE' : 'USB'
}

/// Stands in for the design's "60% ANSI" line: the firmware names its render
/// variant, and a board that ships none falls back to its matrix size.
export function formFactor(device: KeyboardDevice | null): string {
  if (!device) return ''
  const variants = renderVariants(device.layout, device.capabilities)
  const name = variants[device.layout.default_variant]?.name ?? variants[0]?.name
  if (name && name !== 'Matrix') return name
  return `${device.capabilities.num_rows}×${device.capabilities.num_cols} matrix`
}

export function firmwareVersion(device: KeyboardDevice | null): string {
  const v = device?.info.rmk_version
  return v ? `v${v.major}.${v.minor}.${v.patch}` : '—'
}
