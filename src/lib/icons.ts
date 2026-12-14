import type { IconifyJSON } from '@iconify/svelte'
import { addCollection } from '@iconify/svelte'
import icons from './icons.json'

const desktopIcons = {
  'clock-3': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.23" stroke-linecap="round" stroke-linejoin="round" fill="none"><circle cx="8" cy="8" r="6.14"/><path d="M8 4.5v3.85l2.45 1.4"/></g>' },
  'usb': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><circle cx="10" cy="7" r="1"/><circle cx="4" cy="20" r="1"/><path d="M4.7 19.3L19 5m2-2l-3 1l2 2ZM9.26 7.68L5 12l2 5m3-3l5 2l3.5-3.5"/><path d="m18 12l1-1l1 1l-1 1Z"/></g>' },
  'bluetooth': { body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78" d="m7 7l10 10l-5 5V2l5 5L7 17"/>' },
  'chevron-right': { body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78" d="m9 18l6-6l-6-6"/>' },
  'keyboard': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" fill="none"><rect x="1.15" y="3.05" width="13.7" height="9.9" rx="2.08"/><path d="M3.9 5.7h.08m2.6 0h.08m2.6 0h.08m2.6 0H12M3.9 8h.08m2.6 0h.08m2.6 0h.08m2.6 0H12M5.3 10.4h5.4"/></g>' },
  'zap': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.31" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M3.06 3.93Q3.06 2.93 4 3.52L9.03 7.5Q9.65 8 9.03 8.5L4 12.48Q3.06 13.07 3.06 12.07Z"/><path d="M9.2 3.85h4.98M11.71 8h2.47M9.2 12.15h4.98"/></g>' },
  'blend': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.27" stroke-linecap="round" stroke-linejoin="round" fill="none"><rect x="1.32" y="2.15" rx="1.85" width="8.15" height="7.65"/><path d="M7.2 11.55v.44c0 1.22.64 1.85 1.85 1.85h3.85c1.2 0 1.85-.63 1.85-1.85V8.05c0-1.2-.65-1.85-1.85-1.85h-1.63M4.15 7.14h2.5M9.8 11.42h2.25"/></g>' },
  'morse': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.81" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M1.91 5.87h.2m3.02 0h5.45m3.28 0h.21M1.91 10.13h.2m3.27 0h.2m3.03 0h5.46"/></g>' },
  'split': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.28" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M1.12 8h2.17c2.58 0 2.65-4 5.33-4h4.79M11.25 1.96 13.41 4l-2.16 2.04M3.29 8c2.58 0 2.65 4 5.33 4h4.79M11.25 9.96 13.41 12l-2.16 2.04"/></g>' },
  'activity': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.37" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M1 8.4h3.1l2.12-6 3.1 11.1 2.1-7.65 1.1 2.55h2.45"/></g>' },
  'cpu': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" fill="none"><rect x="3.18" y="3.18" width="9.64" height="9.64" rx="2.25"/><rect x="6.45" y="6.45" width="3.1" height="3.1" rx=".72"/><path d="M6 1.6v1.42m4-1.42v1.42M6 13v1.4M10 13v1.4M1.6 6h1.42M1.6 10h1.42M13 6h1.4M13 10h1.4"/></g>' },
  'sliders-horizontal': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.27" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M1.5 4.65h2.45m3.18 0h7.37M1.5 11.35h7.37m3.18 0h2.45"/><circle cx="5.55" cy="4.65" r="1.63"/><circle cx="10.45" cy="11.35" r="1.63"/></g>' },
  'settings': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0a2.34 2.34 0 0 0 3.319 1.915a2.34 2.34 0 0 1 2.33 4.033a2.34 2.34 0 0 0 0 3.831a2.34 2.34 0 0 1-2.33 4.033a2.34 2.34 0 0 0-3.319 1.915a2.34 2.34 0 0 1-4.659 0a2.34 2.34 0 0 0-3.32-1.915a2.34 2.34 0 0 1-2.33-4.033a2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></g>' },
  'panel-left': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></g>' },
  'chevrons-up-down': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.42" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M4.65 5.87 8 2.54l3.35 3.33M4.65 10.13 8 13.46l3.35-3.33"/></g>' },
  'undo-2': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M5.9 3 2.15 6.55l3.75 3.53M2.6 6.55h7.18a3.24 3.24 0 1 1 0 6.48H8.2"/></g>' },
  'redo-2': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M10.1 3l3.75 3.55-3.75 3.53m3.3-3.53H6.22a3.24 3.24 0 1 0 0 6.48H7.8"/></g>' },
  'search': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.46" stroke-linecap="round" stroke-linejoin="round" fill="none"><circle cx="6.76" cy="6.76" r="4.82"/><path d="m10.35 10.35 3.79 3.79"/></g>' },
  'arrow-right': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.37" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M2.15 8h11.7M9 3.15 13.85 8 9 12.85"/></g>' },
  'arrow-up': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.37" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 13.85V2.15M3.15 7 8 2.15 12.85 7"/></g>' },
  'arrow-left': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.37" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M13.85 8H2.15M7 3.15 2.15 8 7 12.85"/></g>' },
  'arrow-down': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.37" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 2.15v11.7m-4.85-4.85L8 13.85 12.85 9"/></g>' },
  'plus': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 2.45v11.1M2.45 8h11.1"/></g>' },
  'star': { body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78" d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>' },
  'chevron-down': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.61" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="m3.55 5.95 4.45 4.28 4.45-4.28"/></g>' },
  'circle-plus': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><circle cx="12" cy="12" r="10"/><path d="M8 12h8m-4-4v8"/></g>' },
  'x': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.49" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M3.6 3.6l8.8 8.8m0-8.8-8.8 8.8"/></g>' },
  'trash-2': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.19" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M2.25 4h11.5M6.1 3.72V2.6c0-.65.36-.98.97-.98h1.86c.61 0 .97.33.97.98v1.12M3.8 4.18l.55 8.55q.09 1.49 1.57 1.49h4.16q1.48 0 1.57-1.49l.55-8.55M6.57 6.4l.21 5.39m2.65-5.39-.21 5.39"/></g>' },
  'grip-vertical': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/></g>' },
  'check': { body: '<g transform="scale(1.5)" stroke="currentColor" stroke-width="1.58" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="m2.7 8.4 3.21 3.45L13.45 4"/></g>' },
  'refresh-cw': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.78"><path d="M3 12a9 9 0 0 1 9-9a9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5m5 4a9 9 0 0 1-9 9a9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></g>' },
  'key-backspace': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.3 4.8h10.1a2.2 2.2 0 0 1 2.2 2.2v10a2.2 2.2 0 0 1-2.2 2.2H9.3a2.4 2.4 0 0 1-1.9-.9l-4.7-5a1.9 1.9 0 0 1 0-2.6l4.7-5a2.4 2.4 0 0 1 1.9-.9Z"/><path d="m11.2 9.2 5.6 5.6m0-5.6-5.6 5.6"/></g>' },
  'key-enter': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 4.8v8a1.7 1.7 0 0 1-1.7 1.7H3.6m5.2-5.2-5.2 5.2 5.2 5.2"/></g>' },
  'key-tab': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3.3 12h13.1M11 6.4l5.6 5.6-5.6 5.6M20.4 5.5v13"/></g>' },
  'key-space': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2.4 9.4v5.4h19.2V9.4"/></g>' },
  'key-shift': { body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20h8v-8h4.7L12 3 3.3 12H8z"/></g>' },
}

/// Without this, `@iconify/svelte` resolves every icon over the network from
/// api.iconify.design — so a desktop build renders no icons offline, and Tauri's
/// CSP blocks the request outright. `pnpm build:icons` regenerates the subset.
export function registerIcons() {
  addCollection({ prefix: 'rmk', width: 24, height: 24, icons: desktopIcons })
  addCollection(icons as IconifyJSON)
}
