const clamp = (n: number) => Math.max(0, Math.min(1, n))
const reducedEffects = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)')

let moveFrame: number | undefined

function reflect(node: HTMLElement, event: PointerEvent, paint: (node: HTMLElement, point: PointerEvent) => void) {
  if (event.pointerType === 'touch' || reducedEffects.matches || !document.hasFocus()) return

  if (moveFrame !== undefined) cancelAnimationFrame(moveFrame)

  // Keep the latest position per frame, but never delay entry or press feedback.
  if (event.type === 'pointermove') {
    moveFrame = requestAnimationFrame(() => {
      moveFrame = undefined
      paint(node, event)
    })
  }
  else {
    moveFrame = undefined
    paint(node, event)
  }
}

export function aimControl(event: PointerEvent) {
  reflect(event.currentTarget as HTMLElement, event, paintControl)
}

function paintControl(element: HTMLElement, event: PointerEvent) {
  const rect = element.getBoundingClientRect()
  element.style.setProperty('--shine-x', `${100 * clamp((event.clientX - rect.left) / rect.width)}%`)
  element.style.setProperty('--shine-y', `${76 * clamp((event.clientY - rect.top) / rect.height)}%`)
}

export function aimKey(event: PointerEvent) {
  reflect(event.currentTarget as HTMLElement, event, paintKey)
}

export function aimKeyNode(key: HTMLElement, event: PointerEvent) {
  reflect(key, event, paintKey)
}

function paintKey(key: HTMLElement, event: PointerEvent) {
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
