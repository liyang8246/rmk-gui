import type { DeviceCapabilities, Key, LayoutInfo, Rect, Variant } from '../rynk'

/// The extent every key and knob fits inside, centre + size in key units. A
/// rotated key counts by its turned outline, so a 1u key at 45° is √2 wide —
/// sizing a board from `rect.w` alone would clip it.
export function variantBounds(variant: Variant): Rect {
  const { keys, encoders } = variant
  if (keys.length === 0 && encoders.length === 0) return { x: 0, y: 0, w: 0, h: 0 }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!
    const { x: cx, y: cy } = key.rect
    if (key.r === 0) {
      const hw = key.rect.w * 0.5
      const hh = key.rect.h * 0.5
      if (cx - hw < minX) minX = cx - hw
      if (cx + hw > maxX) maxX = cx + hw
      if (cy - hh < minY) minY = cy - hh
      if (cy + hh > maxY) maxY = cy + hh
      const r2 = key.rect2
      if (r2) {
        const hw2 = r2.w * 0.5
        const hh2 = r2.h * 0.5
        if (r2.x - hw2 < minX) minX = r2.x - hw2
        if (r2.x + hw2 > maxX) maxX = r2.x + hw2
        if (r2.y - hh2 < minY) minY = r2.y - hh2
        if (r2.y + hh2 > maxY) maxY = r2.y + hh2
      }
      continue
    }
    const rad = (key.r * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    for (let f = 0; f < 2; f++) {
      const rect = f === 0 ? key.rect : key.rect2
      if (!rect) break
      const x0 = rect.x - rect.w * 0.5 - cx
      const x1 = rect.x + rect.w * 0.5 - cx
      const y0 = rect.y - rect.h * 0.5 - cy
      const y1 = rect.y + rect.h * 0.5 - cy
      for (let c = 0; c < 4; c++) {
        const dx = (c & 1) ? x1 : x0
        const dy = (c & 2) ? y1 : y0
        const rx = cx + dx * cos - dy * sin
        const ry = cy + dx * sin + dy * cos
        if (rx < minX) minX = rx
        if (rx > maxX) maxX = rx
        if (ry < minY) minY = ry
        if (ry > maxY) maxY = ry
      }
    }
  }

  for (let i = 0; i < encoders.length; i++) {
    const { x, y } = encoders[i]!
    if (x - 0.5 < minX) minX = x - 0.5
    if (x + 0.5 > maxX) maxX = x + 0.5
    if (y - 0.5 < minY) minY = y - 0.5
    if (y + 0.5 > maxY) maxY = y + 0.5
  }

  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY }
}

/// A firmware built without `[layout].map` answers `GetLayout` with no variants.
/// The matrix is still addressable, so fall back to its bare geometry — as a
/// real `Variant`, so nothing downstream has to know which one it got.
export function matrixVariant(caps: Pick<DeviceCapabilities, 'num_rows' | 'num_cols' | 'num_encoders'>): Variant {
  const keys: Key[] = []
  for (let row = 0; row < caps.num_rows; row++) {
    for (let col = 0; col < caps.num_cols; col++) {
      keys.push({
        row,
        col,
        rect: { x: col + 0.5, y: row + 0.5, w: 1, h: 1 },
        r: 0,
        rect2: undefined,
        pivot: undefined,
      })
    }
  }
  return {
    name: 'Matrix',
    keys,
    encoders: Array.from({ length: caps.num_encoders }, (_, id) => ({
      id,
      x: id + 0.5,
      y: caps.num_rows + 0.5,
      pivot: undefined,
    })),
  }
}

/// What to draw: the firmware's variants, or the bare matrix when it shipped
/// none. Callers that need to say so can check `layout.variants` themselves.
export function renderVariants(
  layout: LayoutInfo | undefined,
  caps: DeviceCapabilities | undefined,
): Variant[] {
  if (!caps) return []
  if (!layout?.variants.length) return [matrixVariant(caps)]
  if (!caps.num_encoders) return layout.variants
  return layout.variants.map((variant) => {
    const encoders = [...variant.encoders]
    const { x, y, w, h } = variantBounds(variant)
    for (let id = 0; id < caps.num_encoders; id++) {
      if (!variant.encoders.some(e => e.id === id))
        encoders.push({ id, x: x - w / 2 + id + 0.5, y: y + h / 2 + 0.5, pivot: undefined })
    }
    return encoders.length === variant.encoders.length ? variant : { ...variant, encoders }
  })
}
