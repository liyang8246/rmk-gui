export type ScreenId
  = | 'keymap' | 'macros' | 'combos' | 'morse' | 'forks' | 'tester'
    | 'device' | 'behavior' | 'settings'

export const SCREENS = [
  { id: 'keymap', icon: 'rmk:keyboard', label: 'Keymap' },
  { id: 'macros', icon: 'rmk:zap', label: 'Macros' },
  { id: 'combos', icon: 'rmk:blend', label: 'Combos' },
  { id: 'morse', icon: 'rmk:morse', label: 'Morse' },
  { id: 'forks', icon: 'rmk:split', label: 'Fork' },
  { id: 'tester', icon: 'rmk:activity', label: 'Key test' },
  { id: 'device', icon: 'rmk:cpu', label: 'Device' },
  { id: 'behavior', icon: 'rmk:sliders-horizontal', label: 'Behavior' },
  { id: 'settings', icon: 'rmk:settings', label: 'Settings' },
] as const satisfies readonly { id: ScreenId, icon: string, label: string }[]

type ProfileView = 'default' | `profile:${number}` | `morse:${number}`

export function workspaceBlocked() {
  return !!document.querySelector('.desktop-shell:is([inert], [aria-hidden]), dialog[open], [role="dialog"][data-state="open"]')
}

class ScreenState {
  current = $state<ScreenId>('keymap')

  profileView = $state<ProfileView>('default')
  profileTrigger = $state<HTMLElement>()

  openProfile(view: ProfileView) {
    this.profileView = view
    this.profileTrigger = document.querySelector<HTMLElement>('.profile-select[aria-expanded=true]')
      ?? (document.activeElement instanceof HTMLElement ? document.activeElement : document.body)
  }

  go(id: ScreenId) { this.current = id }
}

export const screens = new ScreenState()
