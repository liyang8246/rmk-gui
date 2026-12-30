import type { CatalogEntry, CatalogGroup } from './keycatalog'
import { keyGlyph } from './icons'
import { pickerIcon } from './legend'
import { pickerLabel, pickerWidth } from './picker-groups'

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

// The Basic tab mounts a static grid once and delegates input to its container.
export function keyHtml(entry: CatalogEntry, label: string, width: number, height: number, attribute: 'code' | 'entry-id') {
  const title = escapeHtml(entry.title ?? entry.label)
  const text = escapeHtml(label)
  const icon = label === 'Shift' ? 'rmk:key-shift' : pickerIcon(entry.action)
  const side = attribute === 'code' && (entry.sub === 'left' ? 'L' : entry.sub === 'right' ? 'R' : undefined)
  const attrs = [
    `aria-label="${title}" data-legend="${text}"`,
    `data-${attribute}="${escapeHtml(entry.id)}"`,
    icon && `title="${title}"`,
    icon?.startsWith('rmk:key-') && 'data-sign="true"',
    side && `data-side="${side}"`,
  ]
  const sizeAttrs = [width !== 33 && `width:${width}px`, height !== 33 && `height:${height}px`].filter(Boolean)
  if (sizeAttrs.length) attrs.push(`style="${sizeAttrs.join(';')}"`)

  let body: string
  if (icon) {
    const size = icon === 'rmk:key-space' ? 22 : icon.startsWith('rmk:arrow') ? 14 : 16
    body = `<span class="key-engraving"><svg aria-hidden="true" role="img" width="${size}" height="${size}" viewBox="0 0 24 24">${keyGlyph(icon).body}</svg></span>`
  }
  else {
    body = `<span class="key-engraving key-letter${label.length > 1 ? ' key-word' : ''}">${text}</span>`
  }
  if (side) body += `<span class="key-side" aria-hidden="true">${side}</span>`
  return `<button class="key-surface candidate-key" type="button" data-candidate data-state="rest" draggable="true" ${attrs.filter(Boolean).join(' ')}>${body}</button>`
}

const extraRows = new WeakMap<CatalogGroup[], string>()
export function extraRowsHtml(groups: CatalogGroup[]) {
  let html = extraRows.get(groups)
  if (html !== undefined) return html
  html = ''
  for (const row of groups) {
    html += `<section class="picker-group"><h3>${escapeHtml(row.name)}</h3><div class="picker-key-row">`
    for (const entry of row.entries) {
      const label = pickerLabel(entry)
      html += keyHtml(entry, label, pickerWidth(label), 33, 'entry-id')
    }
    html += '</div></section>'
  }
  extraRows.set(groups, html)
  return html
}

export function markCurrent(node: HTMLElement, attribute: 'code' | 'entry-id', id?: string | null) {
  const prev = node.querySelector<HTMLElement>('[aria-current]')
  const next = id ? node.querySelector<HTMLElement>(`[data-${attribute}="${CSS.escape(id)}"]`) : null
  if (prev === next) return
  if (prev) {
    prev.removeAttribute('aria-current')
    prev.dataset.state = 'rest'
  }
  if (next) {
    next.setAttribute('aria-current', 'true')
    next.dataset.state = 'match'
  }
}
