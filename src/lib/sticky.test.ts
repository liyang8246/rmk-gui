import type { StickyProfile } from '../rynk'
import { describe, expect, it } from 'vitest'
import { emptyKeyGroup } from '../stores/keyboard/slots'
import { isStickyProfile, stickyProfile, stickyProfileId } from './sticky'

function profile(entries = 0): StickyProfile {
  return {
    release_on: { key: 'AfterRelease', layer_change: false },
    ignore: { ...emptyKeyGroup(), keys: Array.from({ length: entries }, (_, col) => ({ Pos: { row: 0, col } })) },
    wait_timeout_ms: 1000,
    hold_timeout_ms: 250,
  }
}

describe('sticky profiles', () => {
  it('finds the default and numbered profiles', () => {
    const config = { stickyDefault: profile(), stickyProfiles: [profile(1)] }
    expect(stickyProfile(config, 255)).toBe(config.stickyDefault)
    expect(stickyProfile(config, 0)).toBe(config.stickyProfiles[0])
    expect(stickyProfile(config, 1)).toBeUndefined()
    expect(stickyProfileId({ Sticky: [{ LayerOn: 1 }, 0] })).toBe(0)
    expect(stickyProfileId({ Sticky: [{ LayerOn: 1 }, 255] })).toBeUndefined()
  })

  it('accepts only complete profiles from a backup', () => {
    expect(isStickyProfile(profile(1))).toBe(true)
    expect(isStickyProfile({ ...profile(), hold_timeout_ms: -1 })).toBe(false)
    expect(isStickyProfile({ ...profile(), release_on: { key: 'Later', layer_change: false } })).toBe(false)
    expect(isStickyProfile({ ...profile(), ignore: { builtin: {}, keys: [] } })).toBe(false)
    expect(isStickyProfile({ ...profile(), ignore: { ...emptyKeyGroup(), keys: [{ Pos: { row: 0, col: 256 } }] } })).toBe(false)
    expect(isStickyProfile({ ...profile(), ignore: { ...emptyKeyGroup(), keys: [{ Action: null }] } })).toBe(false)
  })
})
