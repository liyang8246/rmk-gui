// A restored layer can already be selected when its scroll container mounts.
export function revealActiveTab(tab: HTMLElement) {
  const strip = tab.closest<HTMLElement>('[role="radiogroup"]')!
  const observer = new ResizeObserver(() => {
    if (strip.scrollWidth <= strip.clientWidth) return
    const bounds = strip.getBoundingClientRect()
    const item = tab.getBoundingClientRect()
    if (item.left < bounds.left) strip.scrollLeft -= bounds.left - item.left + 4
    else if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right + 4
  })
  observer.observe(strip)
  observer.observe(tab)
  return () => observer.disconnect()
}
