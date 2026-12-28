export { keyGlyph, type KeyIcon } from './key-glyphs'

const rmkIcons: Record<string, { body: string }> = {
  'usb': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><circle cx="10" cy="7" r="1"/><circle cx="4" cy="20" r="1"/><path d="M4.7 19.3L19 5m2-2l-3 1l2 2ZM9.26 7.68L5 12l2 5m3-3l5 2l3.5-3.5"/><path d="m18 12l1-1l1 1l-1 1Z"/></g>' },
  'bluetooth': { body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78" d="m7 7l10 10l-5 5V2l5 5L7 17"/>' },
  'chevron-right': { body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78" d="m9 18l6-6l-6-6"/>' },
  'keyboard': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" fill="none"><rect x="1.15" y="3.05" width="13.7" height="9.9" rx="2.08"/><path d="M3.9 5.7h.08m2.6 0h.08m2.6 0h.08m2.6 0H12M3.9 8h.08m2.6 0h.08m2.6 0h.08m2.6 0H12M5.3 10.4h5.4"/></g>' },
  'arrow-right': { body: '<g transform="scale(1.5)" stroke-width="1.37" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2.15 8h11.7M9 3.15 13.85 8 9 12.85"/></g>' },
  'plus': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 2.45v11.1M2.45 8h11.1"/></g>' },
  'x': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.49" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M3.6 3.6l8.8 8.8m0-8.8-8.8 8.8"/></g>' },
  'refresh-cw': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><path d="M3 12a9 9 0 0 1 9-9a9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5m5 4a9 9 0 0 1-9 9a9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></g>' },
}

const lucideIcons: Record<string, { body: string }> = {}
const parsedCache = new Map<string, DocumentFragment>()
let svgScratch: SVGSVGElement | undefined

export function registerIcons(
  rmk: Record<string, { body: string }>,
  lucide?: Record<string, { body: string }>,
): void {
  Object.assign(rmkIcons, rmk)
  if (lucide) Object.assign(lucideIcons, lucide)
}

function iconBody(name: string): string {
  if (name.startsWith('rmk:')) return rmkIcons[name.slice(4)]?.body ?? ''
  if (name.startsWith('lucide:')) return lucideIcons[name.slice(7)]?.body ?? ''
  return ''
}

export function iconNodes(name: string): DocumentFragment {
  let cached = parsedCache.get(name)
  if (!cached) {
    const body = iconBody(name)
    if (!body) return document.createDocumentFragment()
    cached = document.createDocumentFragment()
    svgScratch ??= document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svgScratch.innerHTML = body
    cached.append(...svgScratch.childNodes)
    parsedCache.set(name, cached)
  }
  return cached.cloneNode(true) as DocumentFragment
}
