import type { AutoMouseLayer, KeyGroup, StickyProfile } from '../rynk'
import { describe, expect, it } from 'vitest'
import { emptyKeyGroup } from '../stores/keyboard/slots'
import { isAutoMouseLayer, sameDevice } from './auto-mouse'
import { keyGroupFits, keyGroupRoom, sameGroupItem } from './key-groups'

function group(entries: number): KeyGroup {
  return { ...emptyKeyGroup(), keys: Array.from({ length: entries }, (_, col) => ({ Pos: { row: 0, col } })) }
}

function profile(entries: number): StickyProfile {
  return { release_on: { key: 'AfterRelease', layer_change: false }, ignore: group(entries), wait_timeout_ms: 1000, hold_timeout_ms: 250 }
}

function entry(patch: Partial<Record<keyof AutoMouseLayer, unknown>> = {}) {
  return {
    device_id: undefined,
    target_layer: 1,
    timeout_ms: 500,
    threshold: 1,
    deactivate_on_key: true,
    deactivate_except: group(4),
    reset_timeout_on_key: false,
    ...patch,
  } as AutoMouseLayer
}

describe('key groups', () => {
  it('share one pool between sticky profiles and auto mouse layers', () => {
    const config = { stickyDefault: profile(2), stickyProfiles: [profile(3), profile(0)], autoMouseLayers: [entry()] }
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

describe('auto mouse layers', () => {
  it('accept only values the firmware accepts', () => {
    expect(isAutoMouseLayer(JSON.parse(JSON.stringify(entry())))).toBe(true)
    expect(isAutoMouseLayer(entry({ device_id: 255, timeout_ms: 0xFFFFFFFF }))).toBe(true)
    for (const patch of [{ device_id: 256 }, { timeout_ms: 0 }, { timeout_ms: 2 ** 32 }, { threshold: 0 }, { threshold: 65536 }, { target_layer: -1 }, { deactivate_except: { keys: [] } }, { deactivate_on_key: 1 }])
      expect(isAutoMouseLayer(entry(patch))).toBe(false)
  })

  it('treat a missing device as one shared fallback', () => {
    expect(sameDevice(entry(), JSON.parse(JSON.stringify(entry())) as AutoMouseLayer)).toBe(true)
    expect(sameDevice(entry({ device_id: 0 }), entry())).toBe(false)
  })
})
