import type { DeviceCapabilities } from '../rynk'
import { describe, expect, it } from 'vitest'
import { wirelessKey, wirelessKeys } from './wireless-keys'

/// The firmware's own default is 3 profiles; the ladder must not depend on it,
/// so every test that cares states the count it is asserting against.
function caps(over: Partial<DeviceCapabilities> = {}): DeviceCapabilities {
  return { ble_enabled: true, num_ble_profiles: 3, is_split: false, ...over } as DeviceCapabilities
}

describe('wirelessKeys', () => {
  it('lays the ladder out the way `process_user` reads it', () => {
    expect(wirelessKeys(caps({ dongle_profile: 3 })).map(k => [k.id, k.label])).toEqual([
      [0, 'BT 0'],
      [1, 'BT 1'],
      [2, 'BT 2'],
      [3, 'BT Next'],
      [4, 'BT Prev'],
      [5, 'BT Clr'],
      [6, 'Out Tgl'],
      [8, 'Dongle'],
    ])
  })

  it('shifts every fixed action with the profile count', () => {
    expect(wirelessKey(6, caps({ num_ble_profiles: 1, dongle_profile: 1 }))?.label).toBe('Dongle')
    expect(wirelessKey(8, caps({ num_ble_profiles: 1, dongle_profile: 1 }))).toBeNull()
  })

  it('offers the peer-clear key only to a split', () => {
    expect(wirelessKeys(caps()).map(k => k.id)).not.toContain(7)
    expect(wirelessKey(7, caps({ is_split: true }))?.label).toBe('Peer Clr')
  })

  it('offers nothing on a build without BLE', () => {
    // The whole ladder sits behind the firmware's `_ble` feature.
    expect(wirelessKeys(caps({ ble_enabled: false }))).toEqual([])
    expect(wirelessKeys(undefined)).toEqual([])
  })

  it('hides the dongle key on firmware with only host slots', () => {
    expect(wirelessKey(8, caps())).toBeNull()
  })

  it('labels the hold gestures on peer and dongle keys', () => {
    const held = wirelessKeys(caps({ is_split: true, dongle_profile: 3 })).filter(k => k.sub === 'hold 5s')
    expect(held.map(k => k.label)).toEqual(['Peer Clr', 'Dongle'])
  })
})
