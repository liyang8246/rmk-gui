import type { CatalogEntry, CatalogGroup } from './keycatalog'
import { BOARD_CODES } from './picker-layout'

function grouped(entries: CatalogEntry[], by: (entry: CatalogEntry) => string): CatalogGroup[] {
  const groups = new Map<string, CatalogEntry[]>()
  for (const entry of entries) {
    const name = by(entry)
    const row = groups.get(name) ?? []
    if (!groups.has(name)) groups.set(name, row)
    row.push(entry)
  }
  return Array.from(groups, ([name, entries]) => ({ name, entries }))
}

export function pickerGroups(catalog: CatalogGroup[]): CatalogGroup[] {
  return catalog.flatMap((group) => {
    if (group.name !== 'Advanced') return [group]
    return grouped(group.entries, (entry) => {
      if (entry.id.startsWith('OSM ')) return 'One-shot'
      if (entry.id.startsWith('Macro ')) return 'Macros'
      if (entry.id.startsWith('Morse ')) return 'Morse'
      return 'Special'
    })
  })
}

export function basicExtras(catalog: CatalogGroup[]): CatalogGroup[] {
  const entries = catalog.filter(g => g.name === 'Basic' || g.name === 'Other').flatMap(g => g.entries)
  const order = ['Function keys', 'Mapping', 'International', 'Numpad', 'Editing', 'Language', 'Locking', 'Legacy']
  const groups = grouped(entries.filter(e => !e.hid || !BOARD_CODES.has(e.hid)), ({ id, hid }) => {
    if (!hid) return 'Mapping'
    if (/^F(?:1[3-9]|2[0-4])$/.test(id)) return 'Function keys'
    if (/^(?:Nonus|International)/.test(id)) return 'International'
    if (id.startsWith('Kp')) return 'Numpad'
    if (/^Language|^NextKeyboardLayout/.test(id)) return 'Language'
    if (id.startsWith('Locking')) return 'Locking'
    if (/^(?:Menu|Execute|Help|Select|Stop|Again|Undo|Cut|Copy|Paste|Find)$/.test(id)) return 'Editing'
    return 'Legacy'
  })
  return groups.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
}

export function slotKeys(catalog: CatalogGroup[], hold: boolean): CatalogGroup[] {
  const byName = new Map(catalog.map(group => [group.name, group.entries]))
  const keyboard = byName.get('Basic') ?? []
  const modifier = /^[LR](?:Ctrl|Shift|Alt|Gui)$/
  const editing = ['Space', 'Backspace', 'Enter', 'Tab', 'Escape', 'Delete', 'CapsLock']
  const volume = ['AudioVolDown', 'AudioVolUp', 'AudioMute']
  const basic = grouped(keyboard, (entry) => {
    const id = entry.id
    if (modifier.test(id)) return 'Modifiers'
    if (/^[A-Z]$/.test(id)) return 'Letters'
    if (/^Kc\d$/.test(id)) return 'Numbers'
    if (/^F(?:[1-9]|1[0-2])$/.test(id)) return 'Function keys'
    if (/^F\d+$/.test(id)) return 'F13–F24'
    if (editing.includes(id)) return 'Editing'
    if (/^(?:Kp|NumLock)/.test(id)) return 'Numpad'
    if (/^(?:Left|Right|Up|Down|Home|End|Insert|PageUp|PageDown)$/.test(id)) return 'Navigation'
    if (/^(?:Grave|Minus|Equal|LeftBracket|RightBracket|Backslash|NonusHash|NonusBackslash|Semicolon|Quote|Comma|Dot|Slash)$/.test(id)) return 'Punctuation'
    return entry.hid ? 'Other keyboard actions' : 'Mapping'
  })
  const order = ['Editing', 'Letters', 'Punctuation', 'Numbers', 'Navigation', 'Function keys', 'Modifiers', 'Numpad', 'Mapping', 'F13–F24', 'Other keyboard actions']
  basic.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  const edit = basic.find(g => g.name === 'Editing')
  edit?.entries.sort((a, b) => editing.indexOf(a.id) - editing.indexOf(b.id))
  const layer = byName.get('Layer') ?? []
  const media = byName.get('Media') ?? []
  const extra = [
    { name: 'Volume', entries: media.filter(e => volume.includes(e.id)) },
    { name: 'Media', entries: media.filter(e => !volume.includes(e.id)) },
    ...catalog.filter(g => g.name !== 'Basic' && g.name !== 'Media'),
  ].filter(group => group.entries.length > 0)
  if (!hold) return [...basic, ...extra]
  return [
    ...basic.filter(g => g.name === 'Modifiers'),
    { name: 'Momentary layers', entries: layer.filter(e => e.id.startsWith('MO ')) },
    ...basic.filter(g => g.name !== 'Modifiers'),
    ...extra.filter(g => g.name !== 'Layer'),
    { name: 'Other layer actions', entries: layer.filter(e => !e.id.startsWith('MO ')) },
  ].filter(g => g.entries.length > 0)
}

export const DEFAULT_PROFILE = 0xFF
