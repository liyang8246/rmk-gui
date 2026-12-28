// A restored layer can already be selected when its scroll container mounts.
export function revealActiveTab(tab: HTMLElement) {
  const strip = tab.closest<HTMLElement>('[role="radiogroup"]')
  if (!strip) return
  let frame: number | undefined
  const reveal = () => {
    frame = undefined
    if (strip.scrollWidth <= strip.clientWidth) return
    const bounds = strip.getBoundingClientRect()
    const item = tab.getBoundingClientRect()
    const masked = strip.hasAttribute('data-start-hidden') || strip.hasAttribute('data-end-hidden')
    const inset = 4 + (masked ? 13 : 0)
    if (item.left < bounds.left + inset) strip.scrollLeft -= bounds.left - item.left + inset
    else if (item.right > bounds.right - inset) strip.scrollLeft += item.right - bounds.right + inset
  }
  frame = requestAnimationFrame(reveal)
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame)
  }
}
