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
  const groups = grouped(entries.filter(e => !e.hid || (!BOARD_CODES.has(e.hid) && !/^(?:Ac[A-Z]|SnapShot|ScreenLock|Kb(?:Power|Mute|Volume))/.test(e.id))), ({ id, hid }) => {
    if (!hid) return 'Mapping'
    if (/^F(?:1[3-9]|2[0-4])$/.test(id)) return 'Function keys'
    if (/^(?:Nonus|International)/.test(id)) return 'International'
    if (id.startsWith('Kp')) return 'Numpad'
    if (/^Language|^NextKeyboardLayout/.test(id)) return 'Language'
    if (id.startsWith('Locking')) return 'Locking'
    if (/^(?:Menu|Execute|Help|Select|Stop|Again|Undo|Cut|Copy|Paste|Find)$/.test(id)) return 'Editing'
    return 'Legacy'
  })
  groups.find(g => g.name === 'Mapping')?.entries.sort((a, b) => a.id === 'transparent' ? -1 : b.id === 'transparent' ? 1 : 0)
  return groups.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
}

export function slotKeys(catalog: CatalogGroup[], hold: boolean): CatalogGroup[] {
  const byName = new Map(catalog.map(group => [group.name, group.entries]))
  const keyboard = [...(byName.get('Basic') ?? []), ...(byName.get('Other') ?? [])]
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
    if (/^(?:Nonus|International|Language|NextKeyboardLayout)/.test(id)) return 'International and language'
    if (/^(?:Grave|Minus|Equal|LeftBracket|RightBracket|Backslash|Semicolon|Quote|Comma|Dot|Slash)$/.test(id)) return 'Punctuation'
    return entry.hid ? 'Other keyboard actions' : 'Mapping'
  })
  const order = ['Editing', 'Letters', 'Punctuation', 'Numbers', 'Navigation', 'Function keys', 'Modifiers', 'Numpad', 'International and language', 'F13–F24', 'Other keyboard actions', 'Mapping']
  basic.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  const edit = basic.find(g => g.name === 'Editing')
  edit?.entries.sort((a, b) => editing.indexOf(a.id) - editing.indexOf(b.id))
  const layer = byName.get('Layer') ?? []
  const media = byName.get('Media') ?? []
  const extra = [
    { name: 'Volume', entries: media.filter(e => volume.includes(e.id)) },
    { name: 'Media', entries: media.filter(e => !volume.includes(e.id)) },
    ...catalog.filter(g => !['Basic', 'Other', 'Media'].includes(g.name)),
  ].filter(group => group.entries.length > 0)
  const navigation = ['Left', 'Down', 'Up', 'Right', 'Insert', 'Home', 'End', 'PageUp', 'PageDown']
  const punctuation = ['Grave', 'Minus', 'Equal', 'LeftBracket', 'RightBracket', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Dot', 'Slash']
  basic.find(g => g.name === 'Punctuation')?.entries.sort((a, b) => punctuation.indexOf(a.id) - punctuation.indexOf(b.id))
  const movement = basic.find(g => g.name === 'Navigation')
  movement?.entries.sort((a, b) => navigation.indexOf(a.id) - navigation.indexOf(b.id))
  extra.find(g => g.name === 'Volume')?.entries.sort((a, b) => volume.indexOf(a.id) - volume.indexOf(b.id))
  if (!hold) return [...basic, ...extra]
  return [
    ...basic.filter(g => g.name === 'Modifiers'),
    { name: 'Momentary layers', entries: layer.filter(e => e.id.startsWith('MO ')) },
    ...basic.filter(g => g.name !== 'Modifiers'),
    ...extra.filter(g => g.name !== 'Layer'),
    { name: 'Other layer actions', entries: layer.filter(e => !e.id.startsWith('MO ')) },
  ].filter(g => g.entries.length > 0)
}

const categories: Record<string, Record<string, string[]>> = {
  Media: {
    'Volume': ['AudioMute', 'AudioVolDown', 'AudioVolUp'],
    'Playback': ['MediaPrevTrack', 'MediaPlayPause', 'MediaNextTrack', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward'],
    'Media controls': ['MediaEject', 'MediaStopEject', 'MediaRandomPlay', 'MediaRepeat', 'MediaSelect'],
    'Brightness': ['BrightnessDown', 'BrightnessUp'],
  },
  Mouse: {
    Pointer: ['MouseLeft', 'MouseUp', 'MouseDown', 'MouseRight'],
    Buttons: ['MouseBtn1', 'MouseBtn3', 'MouseBtn2', 'MouseBtn4', 'MouseBtn5', 'MouseBtn6', 'MouseBtn7', 'MouseBtn8'],
    Wheel: ['MouseWheelLeft', 'MouseWheelUp', 'MouseWheelDown', 'MouseWheelRight'],
    Acceleration: ['MouseAccel0', 'MouseAccel1', 'MouseAccel2'],
  },
  System: {
    'Power': ['SystemPower', 'SystemSleep', 'SystemWake'],
    'Browser': ['WwwSearch', 'WwwHome', 'WwwFavorites', 'WwwBack', 'WwwForward', 'WwwRefresh', 'WwwStop'],
    'Launch': ['Mail', 'Calculator', 'MyComputer', 'ControlPanel', 'Assistant', 'MissionControl', 'Launchpad'],
    'App commands': ['AcNew', 'AcOpen', 'AcClose', 'AcExit', 'AcSave', 'AcPrint', 'AcProperties', 'SnapShot', 'ScreenLock'],
    'App editing': ['AcUndo', 'AcRedo', 'AcCopy', 'AcCut', 'AcPaste', 'AcFind'],
  },
  Device: {
    Firmware: ['Bootloader', 'Reboot', 'ClearEeprom'],
    Combos: ['ComboOn', 'ComboOff', 'ComboToggle'],
    Typing: ['CapsWordToggle'],
  },
}

const labels: Record<string, string> = {
  no: '—',
  AudioMute: 'Mute',
  AudioVolDown: 'Vol −',
  AudioVolUp: 'Vol +',
  MediaPrevTrack: 'Prev',
  MediaPlayPause: 'Play / Pause',
  MediaNextTrack: 'Next',
  MediaPlay: 'Play',
  MediaPause: 'Pause',
  MediaStop: 'Stop',
  MediaRewind: 'Rewind',
  MediaFastForward: 'Fast Fwd',
  MediaEject: 'Eject',
  MediaStopEject: 'Stop / Eject',
  MediaRandomPlay: 'Shuffle',
  MediaRepeat: 'Repeat',
  MediaSelect: 'Media select',
  BrightnessDown: 'Bright −',
  BrightnessUp: 'Bright +',
  MouseLeft: 'Move ←',
  MouseUp: 'Move ↑',
  MouseDown: 'Move ↓',
  MouseRight: 'Move →',
  MouseBtn1: 'Left click',
  MouseBtn2: 'Right click',
  MouseBtn3: 'Middle click',
  MouseBtn4: 'Back',
  MouseBtn5: 'Forward',
  MouseWheelLeft: 'Wheel ←',
  MouseWheelUp: 'Wheel ↑',
  MouseWheelDown: 'Wheel ↓',
  MouseWheelRight: 'Wheel →',
  SystemPower: 'Power',
  SystemSleep: 'Sleep',
  SystemWake: 'Wake',
  WwwSearch: 'Web search',
  WwwHome: 'Web home',
  WwwFavorites: 'Bookmark',
  WwwBack: 'Web back',
  WwwForward: 'Web forward',
  WwwRefresh: 'Reload',
  WwwStop: 'Web stop',
  Calculator: 'Calculator',
  Assistant: 'Assistant',
  Launchpad: 'Launchpad',
  MyComputer: 'My files',
  ControlPanel: 'Control panel',
  MissionControl: 'Mission Control',
  SnapShot: 'Snapshot',
  ScreenLock: 'Screen lock',
  ClearEeprom: 'Clear EEPROM',
  CapsWordToggle: 'Caps Word',
  ComboToggle: 'Toggle',
  ComboOn: 'On',
  ComboOff: 'Off',
  Application: 'App',
  NextKeyboardLayoutSelect: 'Next layout',
  LockingCapsLock: 'Lock Caps',
  LockingNumLock: 'Lock Num',
  LockingScrollLock: 'Lock Scroll',
  AlternateErase: 'Alt erase',
  SystemRequest: 'SysRq',
  ClearAgain: 'Clear again',
  Crsel: 'CrSel',
  Exsel: 'ExSel',
  Backspace: 'Backspace',
  KpEnter: 'Enter',
  GraveEsc: 'Grave or Esc',
  Repeat: 'Repeat last key',
}

function compactLabel(entry: CatalogEntry) {
  const { id, label } = entry
  if (id in labels) return labels[id]!
  if (/^Ac[A-Z]/.test(id)) return id.slice(2)
  if (id.startsWith('MouseBtn')) return `Button ${id.slice(8)}`
  if (id.startsWith('MouseAccel')) return `Accel ${id.slice(10)}`
  if (id.startsWith('International')) return `Intl ${id.slice(13)}`
  if (id.startsWith('Language')) return `Lang ${id.slice(8)}`
  if (id.startsWith('LOFF ')) return id.replace('LOFF', 'Off')
  return label === 'Gui' ? 'GUI' : label
}

export function pickerLabel(entry: CatalogEntry, query = '') {
  const compact = compactLabel(entry)
  if (!query) return compact
  return [entry.title, compact, entry.label, entry.id]
    .find(text => text && text.length <= 32 && text.toLowerCase().includes(query)) ?? compact
}

export function pickerWidth(label: string) {
  return Math.max(33, Math.ceil(17 + label.length * 6.4))
}

export function categoryRows(category: string, groups: CatalogGroup[]): CatalogGroup[] {
  const rows = categories[category]
  if (!rows) return []
  const entries = new Map(groups.flatMap(group => group.entries.map(entry => [entry.id, entry] as const)))
  const result = Object.entries(rows).map(([name, ids]) => ({
    name,
    entries: ids.map(id => entries.get(id)).filter(entry => entry !== undefined),
  })).filter(group => group.entries.length)
  const claimed = new Set(Object.values(rows).flat())
  for (const group of groups) {
    if (category === 'Device' ? !['Control', 'Wireless', 'Light'].includes(group.name) : group.name !== category) continue
    const extra = group.entries.filter(entry => !claimed.has(entry.id))
    if (extra.length) result.push({ name: group.name, entries: extra })
  }
  return result
}

export function indexPicker(groups: CatalogGroup[]) {
  const index = groups.flatMap(group => group.entries.map((entry) => {
    const id = entry.id
    let section = group.name
    if (id === 'KpEqualAs400') section = 'Compatibility'
    else if (id.startsWith('Kp') || id === 'NumLock') section = 'Numpad'
    else if (id.startsWith('Nonus')) section = 'Non-US'
    const keywords = [entry.label, pickerLabel(entry), entry.title, id, section, entry.sub]
    return { entry, section, text: keywords.join('\0').toLowerCase() }
  }))

  return (term: string): CatalogGroup[] => {
    const matches = new Map<string, CatalogEntry[]>()
    const command = /^(?:mo|df|pdf|tg|to|osl|loff) \d+$/.test(term)
    for (const { entry, section, text } of index) {
      if (command ? entry.id.toLowerCase() !== term : !text.includes(term)) continue
      const row = matches.get(section)
      if (row) row.push(entry)
      else matches.set(section, [entry])
    }
    return Array.from(matches, ([name, entries]) => ({ name, entries }))
  }
}
