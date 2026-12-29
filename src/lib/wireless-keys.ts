import type { DeviceCapabilities } from '../rynk'

export type WirelessCapabilities = Pick<DeviceCapabilities, 'ble_enabled' | 'num_ble_profiles' | 'is_split' | 'dongle_profile'>

/// One `Action::User(id)` the firmware gives a wireless meaning.
export interface WirelessKey {
  id: number
  label: string
  /// Second, smaller line on a cap and in the picker.
  sub?: string
  title: string
}

// RMK reserves these User key offsets even when a split or dongle slot is absent.
export function wirelessKeys(caps: WirelessCapabilities | undefined): WirelessKey[] {
  if (!caps?.ble_enabled) return []
  const profiles = caps.num_ble_profiles
  const keys: WirelessKey[] = Array.from({ length: profiles }, (_, slot) => ({
    id: slot,
    label: `BT ${slot}`,
    title: `Switch to BLE profile ${slot}. Hold 5s to pair a replacement host.`,
  }))
  keys.push(
    { id: profiles, label: 'BT Next', title: 'Next BLE profile' },
    { id: profiles + 1, label: 'BT Prev', title: 'Previous BLE profile' },
    { id: profiles + 2, label: 'BT Clr', title: 'Clear the bond on the current BLE profile' },
    { id: profiles + 3, label: 'Out Tgl', title: 'Toggle the preferred output between USB and BLE' },
  )
  if (caps.is_split) {
    keys.push({ id: profiles + 4, label: 'Peer Clr', sub: 'hold 5s', title: 'Hold 5s to clear the split peer bond' })
  }
  if (caps.dongle_profile !== undefined) {
    keys.push({ id: profiles + 5, label: 'Dongle', sub: 'hold 5s', title: 'Switch to the dongle. Hold 5s to pair a replacement dongle.' })
  }
  return keys
}

/// What `User(id)` means on this device, or null when the ladder does not reach
/// it — a keymap can hold a `User` id the firmware ignores.
export function wirelessKey(id: number, caps: WirelessCapabilities | undefined): WirelessKey | null {
  return wirelessKeys(caps).find(k => k.id === id) ?? null
}
