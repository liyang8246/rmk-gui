function glyph(path: string, arrow = false) {
  const transform = arrow ? 'scale(1.5)' : undefined
  const strokeWidth = arrow ? 1.37 : undefined
  const attributes = arrow ? ` transform="${transform}" stroke-width="${strokeWidth}"` : ''
  const body = `<g${attributes} fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></g>`
  return { body, path, transform, strokeWidth }
}

export const KEY_GLYPHS = {
  'arrow-right': glyph('M2.15 8h11.7M9 3.15 13.85 8 9 12.85', true),
  'arrow-up': glyph('M8 13.85V2.15M3.15 7 8 2.15 12.85 7', true),
  'arrow-left': glyph('M13.85 8H2.15M7 3.15 2.15 8 7 12.85', true),
  'arrow-down': glyph('M8 2.15v11.7m-4.85-4.85L8 13.85 12.85 9', true),
  'key-backspace': glyph('M9.3 4.8h10.1a2.2 2.2 0 0 1 2.2 2.2v10a2.2 2.2 0 0 1-2.2 2.2H9.3a2.4 2.4 0 0 1-1.9-.9l-4.7-5a1.9 1.9 0 0 1 0-2.6l4.7-5a2.4 2.4 0 0 1 1.9-.9ZM11.2 9.2l5.6 5.6m0-5.6-5.6 5.6'),
  'key-enter': glyph('M20.5 4.8v8a1.7 1.7 0 0 1-1.7 1.7H3.6m5.2-5.2-5.2 5.2 5.2 5.2'),
  'key-tab': glyph('M3.3 12h13.1M11 6.4l5.6 5.6-5.6 5.6M20.4 5.5v13'),
  'key-space': glyph('M2.4 9.4v5.4h19.2V9.4'),
  'key-shift': glyph('M8 20h8v-8h4.7L12 3 3.3 12H8z'),
}

export type KeyIcon = `rmk:${keyof typeof KEY_GLYPHS}`

// Only the bundled, fixed-size keyboard artwork is used on keycaps.
export function keyGlyph(icon: KeyIcon) {
  return KEY_GLYPHS[icon.slice(4) as keyof typeof KEY_GLYPHS]
}
