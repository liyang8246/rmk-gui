import type { KeyGroup, StickyProfile } from '../rynk'
import { describe, expect, it } from 'vitest'
import { emptyKeyGroup } from '../stores/keyboard/slots'
import { keyGroupFits, keyGroupRoom, sameGroupItem } from './key-groups'

function group(entries: number): KeyGroup {
  return { ...emptyKeyGroup(), keys: Array.from({ length: entries }, (_, col) => ({ Pos: { row: 0, col } })) }
}

function profile(entries: number): StickyProfile {
  return { release_on: { key: 'AfterRelease', layer_change: false }, ignore: group(entries), wait_timeout_ms: 1000, hold_timeout_ms: 250 }
}

describe('key groups', () => {
  it('share one pool between sticky profiles and entries the app cannot edit', () => {
    const config = { stickyDefault: profile(2), stickyProfiles: [profile(3), profile(0)], keyGroupReserved: 4 }
    const limits = { key_group_pool_size: 10, max_key_group_items: 4 }
    expect(keyGroupRoom(config, limits)).toBe(1)
    expect(keyGroupFits(config, limits, group(2), group(3))).toBe(true)
    expect(keyGroupFits(config, limits, group(2), group(4))).toBe(false)
    expect(keyGroupFits(config, limits, group(4), group(5))).toBe(false)
    expect(keyGroupFits(config, limits, group(6), group(5))).toBe(true)
  })

  it('compare entries by action or position', () => {
    const tab = { Action: { Key: { Hid: 'Tab' } } } as const
    expect(sameGroupItem(tab, { Action: { Key: { Hid: 'Tab' } } })).toBe(true)
    expect(sameGroupItem(tab, { Pos: { row: 0, col: 0 } })).toBe(false)
    expect(sameGroupItem({ Pos: { row: 0, col: 1 } }, { Pos: { row: 0, col: 1 } })).toBe(true)
    expect(sameGroupItem({ Pos: { row: 0, col: 1 } }, { Pos: { row: 1, col: 0 } })).toBe(false)
  })
})
