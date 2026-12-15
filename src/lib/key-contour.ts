const steps = 1024
const ramp = 0.305
const turnRate = Math.PI / (2 * (1 - ramp))

// Integrate one octant of the G3 corner. The other half is its mirror.
function heading(s: number) {
  if (s >= ramp) return turnRate * (s - ramp / 2)
  return turnRate / 2 * (s - ramp / Math.PI * Math.sin(s * Math.PI / ramp))
}

const angles = Array.from({ length: steps + 1 }, (_, i) => heading(i / (2 * steps)))
const sine = angles.map(Math.sin)
const cosine = angles.map(Math.cos)
const horizontal = new Float64Array(steps + 1)
const vertical = new Float64Array(steps + 1)
for (let i = 1; i <= steps; i++) {
  const angle = heading((i - 0.5) / (2 * steps))
  horizontal[i] = horizontal[i - 1]! + Math.cos(angle)
  vertical[i] = vertical[i - 1]! + Math.sin(angle)
}

export function cornerArc(inset: number) {
  const factor = inset / vertical[steps]!
  const extent = (horizontal[steps]! + vertical[steps]!) * factor
  return {
    x: horizontal.map(value => extent - value * factor),
    y: vertical.map(value => value * factor),
    sine,
    cosine,
    extent,
  }
}

type Point = [number, number]
const turns = new Map<string, Point[]>()

function turn(radius: number, offset: number, stride: number) {
  const id = [radius, offset, stride].join('/')
  const cached = turns.get(id)
  if (cached) return cached
  const arc = cornerArc(radius * (1 - Math.SQRT1_2))
  const points: Point[] = []
  for (let i = 0; i <= steps; i += stride) {
    points.push([arc.x[i]! + offset * (1 - sine[i]!), arc.y[i]! + offset * (1 - cosine[i]!)])
  }
  for (let i = points.length - 2; i >= 0; i--) {
    const [x, y] = points[i]!
    points.push([y, x])
  }
  if (turns.size >= 192) turns.clear()
  turns.set(id, points)
  return points
}

// Move along the normal so the inner contour stays equidistant through the turn.
export function panelPath(width: number, height: number, radii: number[], offset = 0, inset = 0, stride = 16) {
  const points: string[] = []
  const add = (x: number, y: number) => points.push(`${Math.round((x + inset) * 1000) / 1000} ${Math.round((y + inset) * 1000) / 1000}`)
  for (const [a, b] of turn(radii[0]!, offset, stride)) add(b, a)
  for (const [a, b] of turn(radii[1]!, offset, stride)) add(width - a, b)
  for (const [a, b] of turn(radii[2]!, offset, stride)) add(width - b, height - a)
  for (const [a, b] of turn(radii[3]!, offset, stride)) add(a, height - b)
  return `M${points.join('L')}Z`
}
