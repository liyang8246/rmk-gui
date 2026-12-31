import { DEFAULT_STICKY_PROFILE } from './action-eq'
import { toast } from './toast.svelte'

export type ScreenId
  = | 'keymap' | 'macros' | 'combos' | 'morse' | 'sticky' | 'mouse' | 'forks' | 'tester'
    | 'device' | 'settings'

export const SCREENS = [
  { id: 'keymap', icon: 'rmk:keyboard', label: 'Keymap' },
  { id: 'macros', icon: 'rmk:zap', label: 'Macros' },
  { id: 'combos', icon: 'rmk:blend', label: 'Combos' },
  { id: 'morse', icon: 'rmk:morse', label: 'Morse' },
  { id: 'sticky', icon: 'rmk:pin', label: 'Sticky' },
  { id: 'mouse', icon: 'rmk:pointer', label: 'Auto mouse' },
  { id: 'forks', icon: 'rmk:split', label: 'Fork' },
  { id: 'tester', icon: 'rmk:activity', label: 'Key test' },
  { id: 'device', icon: 'rmk:cpu', label: 'Keyboard' },
  { id: 'settings', icon: 'rmk:settings', label: 'Settings' },
] as const satisfies readonly { id: ScreenId, icon: string, label: string }[]

export type ProfileView = 'default' | `profile:${number}` | `morse:${number}`

export function workspaceBlocked() {
  return !!document.querySelector('.desktop-shell:is([inert], [aria-hidden]), dialog[open], [role="dialog"][data-state="open"]')
}

class ScreenState {
  current = $state<ScreenId>('keymap')

  macroSlot = $state<number | null>(null)
  macroText = $state<Record<number, { value: string, saving: boolean } | undefined>>({})
  pendingText(mode: 'now' | 'after-writes' = 'now') {
    return Object.values(this.macroText).find(draft => draft?.value && (mode === 'now' || !draft.saving))
  }

  canLeaveKeyboard(mode: 'now' | 'after-writes' = 'now') {
    const draft = this.pendingText(mode)
    if (!draft) return true
    toast.warning(draft.saving ? 'Wait for the text step to finish saving.' : 'Add or cancel the text step in Macros before leaving.')
    return false
  }

  profileView = $state<ProfileView>('default')
  profileTrigger = $state<HTMLElement>()
  stickyProfile = $state(DEFAULT_STICKY_PROFILE)

  openProfile(view: ProfileView) {
    this.profileView = view
    this.profileTrigger = document.querySelector<HTMLElement>('.profile-select[aria-expanded=true]')
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : document.body)
  }

  openStickyProfile(id: number) {
    this.stickyProfile = id
    this.go('sticky')
  }

  go(id: ScreenId) { this.current = id }
}

export const screens = new ScreenState()
