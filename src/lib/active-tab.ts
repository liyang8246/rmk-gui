// A restored layer can already be selected when its scroll container mounts.
export function revealActiveTab(tab: HTMLElement) {
  const strip = tab.closest<HTMLElement>('[role="radiogroup"]')!
  const observer = new ResizeObserver(() => {
    if (strip.scrollWidth <= strip.clientWidth) return
    const bounds = strip.getBoundingClientRect()
    const item = tab.getBoundingClientRect()
    const inset = strip.hasAttribute('data-start-hidden') || strip.hasAttribute('data-end-hidden') ? 13 : 4
    if (item.left < bounds.left + inset) strip.scrollLeft -= bounds.left - item.left + inset
    else if (item.right > bounds.right - inset) strip.scrollLeft += item.right - bounds.right + inset
  })
  observer.observe(strip)
  observer.observe(tab)
  return () => observer.disconnect()
}
