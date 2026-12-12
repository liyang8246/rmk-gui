type Point = [number, number]

const RAMP = 0.305
const STEPS = 24
const curve: Point[] = []

// Integrate the design's cosine-curvature corner once, normalized at 45°.
let x = 0
let y = 0
for (let index = 0; index <= STEPS; index++) {
  curve.push([x, y])
  if (index === STEPS) break
  const s = (index + 0.5) / (STEPS * 2)
  const limit = Math.PI / (2 * (1 - RAMP))
  const heading = s < RAMP
    ? limit / 2 * (s - RAMP / Math.PI * Math.sin(s * Math.PI / RAMP))
    : limit * (s - RAMP / 2)
  x += Math.cos(heading)
  y += Math.sin(heading)
}

const corner = curve.map(([dx, dy]): Point => [(x + y - dx) / y, dy / y])
corner.push(...corner.slice(0, -1).reverse().map(([a, b]): Point => [b, a]))
const cache = new Map<string, string>()

export function keyContour(width: number, height: number) {
  const id = `${width}:${height}`
  const existing = cache.get(id)
  if (existing) return existing
  const retreat = Math.min(width, height) * 0.0755
  const points: string[] = []

  function append(turn: (a: number, b: number) => Point) {
    for (const [a, b] of corner) {
      const [px, py] = turn(a * retreat, b * retreat)
      points.push(`${(px / width * 100).toFixed(3)}% ${(py / height * 100).toFixed(3)}%`)
    }
  }

  append((a, b) => [b, a])
  append((a, b) => [width - a, b])
  append((a, b) => [width - b, height - a])
  append((a, b) => [a, height - b])
  const polygon = `polygon(${points.join(',')})`
  cache.set(id, polygon)
  return polygon
}
