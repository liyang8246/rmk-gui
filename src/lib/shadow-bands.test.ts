import { describe, expect, it } from 'vitest'
import { shadowBands } from './shadow-bands'

const frame = { left: 10, top: 20, width: 1080, height: 788 }
const pane = { left: 183, top: 28, right: 1082, bottom: 800 }

describe('workspace shadow bands', () => {
  it('clips in pane coordinates for a translated single panel', () => {
    const bands = shadowBands(frame, [pane])
    expect(bands).toHaveLength(4)
    expect(bands.find(b => b.side === 'top')).toMatchObject({ x: -173, y: -8, width: 1080 })
    expect(bands.find(b => b.side === 'bottom')!.y).toBeLessThan(pane.bottom - pane.top)
  })

  it('covers the gutter and outer edges once, leaving the opaque interiors out', () => {
    const bands = shadowBands(frame, [{ ...pane, bottom: 455.5 }, { ...pane, top: 462.5 }])
    function coverage(x: number, y: number) {
      return bands.filter(b => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height).length
    }
    for (const x of [0, 173, 197, 600, 1048, 1079]) {
      for (const y of [0, 8, 435, 440, 443, 780, 787]) expect(coverage(x, y)).toBe(1)
    }
    for (const y of [80, 700]) {
      expect(coverage(173, y)).toBe(1)
      expect(coverage(600, y)).toBe(0)
      expect(coverage(1072, y)).toBe(1)
    }
  })

  it('falls back to the full filter when there is no interior to skip', () => {
    expect(shadowBands(frame, [])).toEqual([])
    expect(shadowBands(frame, [{ ...pane, right: 200 }])).toEqual([])
    expect(shadowBands(frame, [{ ...pane, bottom: 44 }, { ...pane, top: 51 }])).toEqual([])
  })
})
