import type { StenoKey } from '../rynk'
import type { KeyboardConfig } from '../stores/keyboard/types'

// Rynk 0.2 backups stored the Plover HID chart index wherever a Steno action appeared.
const LEGACY_STENO_KEYS: readonly StenoKey[] = [
  'S1',
  'T',
  'K',
  'P',
  'W',
  'H',
  'R',
  'A',
  'O',
  'STAR1',
  'RE',
  'RU',
  'RF',
  'RR',
  'RP',
  'RB',
  'RL',
  'RG',
  'RT',
  'RS',
  'RD',
  'RZ',
  'NUM1',
  'S2',
  'STAR2',
  'STAR3',
  'STAR4',
  'NUM2',
  'NUM3',
  'NUM4',
  'NUM5',
  'NUM6',
  'NUM7',
  'NUM8',
  'NUM9',
  'NUMA',
  'NUMB',
  'NUMC',
  'X1',
  'X2',
  'X3',
  'X4',
  'X5',
  'X6',
  'X7',
  'X8',
  'X9',
  'X10',
  'X11',
  'X12',
  'X13',
  'X14',
  'X15',
  'X16',
  'X17',
  'X18',
  'X19',
  'X20',
  'X21',
  'X22',
  'X23',
  'X24',
  'X25',
  'X26',
]

function isConfigShaped(v: unknown): v is KeyboardConfig {
  if (typeof v !== 'object' || v === null) return false
  const c = v as Record<string, unknown>
  return Array.isArray(c.keymap) && Array.isArray(c.combos)
    && Array.isArray(c.macros) && Array.isArray(c.morses)
    && Array.isArray(c.forks) && Array.isArray(c.encoders)
    && typeof c.defaultLayer === 'number'
    && typeof c.behavior === 'object' && c.behavior !== null
}

export function parseBackup(text: string): KeyboardConfig | null {
  const parsed: unknown = JSON.parse(text, (key, value: unknown) => {
    if (key === 'Steno' && typeof value === 'number') {
      const steno = LEGACY_STENO_KEYS[value]
      if (steno === undefined) throw new RangeError(`Unknown steno key index ${value}`)
      return steno
    }
    return value
  })
  const config = parsed && typeof parsed === 'object' && 'config' in parsed ? parsed.config : parsed
  if (!isConfigShaped(config)) return null
  for (const fork of config.forks) fork.layers ??= 0xFFFFFFFF
  return config
}
