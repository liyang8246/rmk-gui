import { preference, savePreference } from './preferences'

export type Theme = 'light' | 'dark'

export const ACCENTS = [
  { label: 'Mist blue', value: '#406f9b' },
  { label: 'Pearl orange', value: '#ae5429' },
] as const

const THEME_KEY = 'rmk-theme'
const ACCENT_KEY = 'rmk-accent'
const HEX_COLOR = /^#[\da-f]{6}$/i

function visibleAccent(hex: string): boolean {
  if (!HEX_COLOR.test(hex)) return false
  const rgb = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]! + 0.05) >= 3
}

class ThemeState {
  #value = $state<Theme>(preference(THEME_KEY) === 'dark' ? 'dark' : 'light')
  #accent = $state(preference(ACCENT_KEY) ?? ACCENTS[0].value)

  get value() { return this.#value }
  get accent() { return this.#accent }

  set(next: Theme) {
    this.#value = next
    savePreference(THEME_KEY, next)
    document.documentElement.classList.toggle('dark', next === 'dark')
  }

  setAccent(value: string) {
    if (!visibleAccent(value)) return false
    this.#accent = value.toLowerCase()
    savePreference(ACCENT_KEY, this.#accent)
    document.documentElement.style.setProperty('--rmk-accent', this.#accent)
    const red = Number.parseInt(value.slice(1, 3), 16)
    const blue = Number.parseInt(value.slice(5, 7), 16)
    document.documentElement.style.setProperty('--warmth', `${Math.min(1, Math.max(0, (red - blue) / 133)) * 100}%`)
    return true
  }
}

export const theme = new ThemeState()

theme.set(theme.value)
if (!theme.setAccent(theme.accent)) theme.setAccent(ACCENTS[0].value)
