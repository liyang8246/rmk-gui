export type ScreenId
  = | 'keymap' | 'macros' | 'combos' | 'morse' | 'forks' | 'tester'
    | 'device' | 'behavior' | 'settings'

export const SCREENS = [
  { id: 'keymap', icon: 'lucide:keyboard', label: 'Keymap' },
  { id: 'macros', icon: 'lucide:list-video', label: 'Macros' },
  { id: 'combos', icon: 'lucide:combine', label: 'Combos' },
  { id: 'morse', icon: 'lucide:list', label: 'Morse' },
  { id: 'forks', icon: 'lucide:shuffle', label: 'Fork' },
  { id: 'tester', icon: 'lucide:activity', label: 'Test' },
  { id: 'device', icon: 'lucide:cpu', label: 'Device' },
  { id: 'behavior', icon: 'lucide:sliders-horizontal', label: 'Behavior' },
  { id: 'settings', icon: 'lucide:settings', label: 'Settings' },
] as const satisfies readonly { id: ScreenId, icon: string, label: string }[]

class ScreenState {
  current = $state<ScreenId>('keymap')

  morseProfileSlot = $state<number | null>(null)

  openProfile(slot: number | null) {
    this.morseProfileSlot = slot
    this.go('behavior')
  }

  go(id: ScreenId) { this.current = id }
}

export const screens = new ScreenState()
