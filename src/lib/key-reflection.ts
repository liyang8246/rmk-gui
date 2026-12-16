const clamp = (n: number) => Math.max(0, Math.min(1, n))
const reducedEffects = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)')

// Sampling the glint on entry and press avoids repainting the gradient on every pointer move.
function showsGlint(event: PointerEvent) {
  return event.pointerType !== 'touch' && !reducedEffects.matches
    && document.hasFocus() && !document.documentElement.classList.contains('dark')
}

export function aimControl(event: PointerEvent) {
  if (!showsGlint(event)) return
  const element = event.currentTarget as HTMLElement
  const rect = element.getBoundingClientRect()
  element.style.setProperty('--shine-x', `${100 * clamp((event.clientX - rect.left) / rect.width)}%`)
  element.style.setProperty('--shine-y', `${76 * clamp((event.clientY - rect.top) / rect.height)}%`)
}

export function aimKey(event: PointerEvent) {
  if (!showsGlint(event)) return
  const key = event.currentTarget as HTMLElement
  const { rotation } = key.dataset
  const rect = key.getBoundingClientRect()
  const angle = Number(rotation ?? 0) * Math.PI / 180
  const u = event.clientX - rect.left - rect.width / 2
  const v = event.clientY - rect.top - rect.height / 2
  const x = Math.cos(angle) * u + Math.sin(angle) * v
  const y = Math.cos(angle) * v - Math.sin(angle) * u
  const nx = 2 * x / key.offsetWidth
  const ny = 2 * y / key.offsetHeight
  const distance = Math.max(Math.abs(nx), Math.abs(ny))
  if (distance < 0.05) return
  const lateral = Math.abs(nx) / (Math.abs(nx) + Math.abs(ny))
  key.style.setProperty('--aim-x', `${50 + 50 * nx / distance}%`)
  key.style.setProperty('--aim-y', `${50 + 50 * ny / distance}%`)
  key.style.setProperty('--aim-rx', `${69 - 46 * lateral}%`)
  key.style.setProperty('--aim-ry', `${23 + 42 * lateral}%`)
  key.style.setProperty('--aim-angle', `${180 + Math.atan2(x, -y) * 180 / Math.PI}deg`)
}
