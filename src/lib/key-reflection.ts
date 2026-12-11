export function aimKey(event: PointerEvent) {
  if (event.pointerType === 'touch' || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return
  const key = event.currentTarget as HTMLElement
  const bounds = key.getBoundingClientRect()
  key.style.setProperty('--reflection-x', `${((event.clientX - bounds.left) / bounds.width * 100).toFixed(1)}%`)
  key.style.setProperty('--reflection-y', `${((event.clientY - bounds.top) / bounds.height * 100).toFixed(1)}%`)
}
