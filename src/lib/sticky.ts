import type { KeyAction, StickyOnKeyReleaseMode, StickyProfile } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'
import { DEFAULT_STICKY_PROFILE } from './action-eq'
import { isKeyGroup, isUint } from './key-groups'

export const RELEASE_MODES: readonly { value: StickyOnKeyReleaseMode, label: string }[] = [
  { value: 'AfterRelease', label: 'After next key release' },
  { value: 'AfterPress', label: 'After next key press' },
  { value: 'BeforePress', label: 'Before next key press' },
  { value: 'None', label: 'Never' },
]

export function stickyProfile(config: Pick<KeyboardConfig, 'stickyDefault' | 'stickyProfiles'>, id: number): StickyProfile | undefined {
  return id === DEFAULT_STICKY_PROFILE ? config.stickyDefault : config.stickyProfiles[id]
}

export function stickyProfileId(action: KeyAction | undefined): number | undefined {
  if (action && typeof action === 'object' && 'Sticky' in action) {
    const id = action.Sticky[1]
    if (id !== DEFAULT_STICKY_PROFILE) return id
  }
}

export function isStickyProfile(v: unknown): v is StickyProfile {
  if (typeof v !== 'object' || v === null) return false
  const { release_on, ignore, wait_timeout_ms, hold_timeout_ms } = v as Partial<StickyProfile>
  return RELEASE_MODES.some(mode => mode.value === release_on?.key)
    && typeof release_on?.layer_change === 'boolean'
    && isKeyGroup(ignore)
    && isUint(wait_timeout_ms, 65535) && isUint(hold_timeout_ms, 65535)
}
