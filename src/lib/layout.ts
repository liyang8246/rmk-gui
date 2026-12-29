import type { DeviceCapabilities, Key, LayoutInfo, Rect, Variant } from '../rynk'

// Rotate both rectangles about the primary key's centre, including ISO-style keys.
export function variantBounds({ keys, encoders }: Variant): Rect {
  if (!keys.length && !encoders.length) return { x: 0, y: 0, w: 0, h: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  function include(x: number, y: number, w: number, h: number) {
    minX = Math.min(minX, x - w / 2)
    minY = Math.min(minY, y - h / 2)
    maxX = Math.max(maxX, x + w / 2)
    maxY = Math.max(maxY, y + h / 2)
  }

  for (const { rect, rect2, r } of keys) {
    const { x, y, w, h } = rect
    if (!r) {
      include(x, y, w, h)
      if (rect2) include(rect2.x, rect2.y, rect2.w, rect2.h)
      continue
    }
    const angle = r * Math.PI / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const c = Math.abs(cos)
    const s = Math.abs(sin)
    include(x, y, c * w + s * h, s * w + c * h)
    if (rect2) {
      const dx = rect2.x - x
      const dy = rect2.y - y
      include(x + dx * cos - dy * sin, y + dx * sin + dy * cos, c * rect2.w + s * rect2.h, s * rect2.w + c * rect2.h)
    }
  }
  for (const { x, y } of encoders) include(x, y, 1, 1)
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY }
}

export function matrixVariant(caps: Pick<DeviceCapabilities, 'num_rows' | 'num_cols' | 'num_encoders'>): Variant {
  const keys: Key[] = []
  for (let row = 0; row < caps.num_rows; row++) {
    for (let col = 0; col < caps.num_cols; col++) {
      keys.push({
        row,
        col,
        r: 0,
        rect2: undefined,
        pivot: undefined,
        rect: { x: col + 0.5, y: row + 0.5, w: 1, h: 1 },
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

// Keep inferred positions out of the firmware layout used in backups.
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
