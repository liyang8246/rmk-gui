type Frame = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>
type Box = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom'>

export const shadowPadding = 24

// Keep the blur kernel and the rounded corners inside each strip. Only opaque pane interiors are skipped.
export function shadowBands(frame: Frame, [upper, lower]: Box[]) {
  if (!upper) return []
  const inset = shadowPadding
  const last = lower ?? upper
  const left = Math.ceil(Math.max(upper.left, last.left) - frame.left) + inset
  const right = Math.floor(Math.min(upper.right, last.right) - frame.left) - inset
  const top = Math.ceil(upper.top - frame.top) + inset
  const bottom = Math.floor(last.bottom - frame.top) - inset
  if (right <= left || bottom <= top) return []

  // The single pane's filters are inside its translated group. Split shadows use frame coordinates.
  const x = lower ? 0 : frame.left - upper.left
  const y = lower ? 0 : frame.top - upper.top
  const bands = [
    { side: 'top', x, y, width: frame.width, height: top },
    { side: 'bottom', x, y: y + bottom, width: frame.width, height: frame.height - bottom },
    { side: 'left', x, y: y + top, width: left, height: bottom - top },
    { side: 'right', x: x + right, y: y + top, width: frame.width - right, height: bottom - top },
  ]
  if (lower) {
    const start = Math.floor(upper.bottom - frame.top) - inset
    const end = Math.ceil(lower.top - frame.top) + inset
    if (start <= top || end >= bottom) return []
    bands.push({ side: 'gap', x: left, y: start, width: right - left, height: end - start })
  }
  return bands
}
