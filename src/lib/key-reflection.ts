import { cornerArc, panelPath } from './key-contour'

type RGB = number[]
type Finish = 'rest' | 'target' | 'match' | 'drag'
const surfaces = new Map<string, string>()
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const bell = (n: number) => Math.exp(-n * n)
const channels = (hex: string) => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))
const mix = (a: RGB, b: RGB, amount: number) => a.map((value, i) => value + (b[i]! - value) * amount)
const paper = [255, 255, 255]
const mist = channels('#406f9b')
const neutralRim = ['#edf0f2', '#cdd7df', '#d8dfe5'].map(channels)
const neutralFace = [paper, [252, 253, 254], [249, 251, 252]]
const highlights = [
  { x: 0.35, y: 0, rx: 0.70, ry: 0.23, weight: 1 },
  { x: 0, y: 0.29, rx: 0.2, ry: 0.52, weight: 0.66 },
  { x: 0.84, y: 1, rx: 0.47, ry: 0.19, weight: 0.39 },
]

function reflection(u: number, v: number) {
  let dark = 1
  for (const spot of highlights) {
    const distance = clamp(Math.hypot((u - spot.x) / spot.rx, (v - spot.y) / spot.ry))
    let fade = 1 - distance
    if (spot.weight === 1) fade = distance < 0.39 ? 1 - 0.45 * distance / 0.39 : 0.55 * (1 - distance) / 0.61
    dark *= 1 - 0.8 * 0.58 * spot.weight * fade
  }
  return 1 - dark
}

function paintRamp(data: Uint8ClampedArray, at: number, colors: RGB[], stops: RGB, position: number, light: number) {
  const segment = position < stops[1]! ? 0 : 1
  const start = stops[segment]!
  const fraction = clamp((position - start) / (stops[segment + 1]! - start))
  const a = colors[segment]!
  const b = colors[segment + 1]!
  for (let i = 0; i < 3; i++) {
    const value = a[i]! + (b[i]! - a[i]!) * fraction
    data[at + i] = value + (255 - value) * light
  }
  data[at + 3] = 255
}

function direction(degrees: number, width: number, height: number) {
  const angle = degrees * Math.PI / 180
  const x = Math.sin(angle) * width
  const y = -Math.cos(angle) * height
  const length = Math.abs(x) + Math.abs(y)
  return { x: x / length, y: y / length }
}

function colorsFor(state: Finish, accent: RGB) {
  if (state === 'rest') return { rim: neutralRim, face: neutralFace }
  if (state === 'match') {
    return { rim: Array.from({ length: 3 }, () => mix(paper, accent, 0.5)), face: Array.from({ length: 3 }, () => mix(paper, accent, 0.06)) }
  }
  const shade = (hex: string, weight: number) => channels(hex).map((base, i) => base + weight * (accent[i]! - mist[i]!))
  const ink = mix(accent, [26, 52, 75], 0.42)
  return {
    rim: [shade('#adc2d6', 0.4), shade('#739abb', 0.65), shade('#a2bcd2', 0.43)].map(color => mix(color, ink, 0.43)),
    face: [shade('#f0f5fa', 0.045), shade('#e6eef6', 0.09), shade('#e9f0f7', 0.075)],
  }
}

// Sample once per distinct face, in window light coordinates even on rotated thumb keys.
export function keySurface(width: number, height: number, large: boolean, rotation: number, state: Finish, accent: string) {
  const id = [width, height, large, rotation, state, state === 'rest' ? '' : accent].join('/')
  const cached = surfaces.get(id)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = Math.round((width + 18) * 3)
  canvas.height = Math.round((height + 18) * 3)
  const context = canvas.getContext('2d')
  if (!context) return 'none'
  const image = context.createImageData(canvas.width, canvas.height)
  const pixels = image.data
  const angle = rotation * Math.PI / 180
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const w = Math.abs(width * cos) + Math.abs(height * sin)
  const h = Math.abs(height * cos) + Math.abs(width * sin)
  const inset = Math.min(width, height) * (large ? 0.0756 : 0.0743)
  const arc = cornerArc(inset)
  const selected = state !== 'rest'
  const rim = selected ? (state === 'match' ? 0.78 : 1.32) : (large ? 0.51 : 0.50)
  const tint = channels(accent)
  const palette = colorsFor(state, tint)
  const edge = direction(153, w, h)
  const face = direction(selected ? 160 : 159, w, h)
  const faceStops = selected ? [0.02, 0.61, 1] : [0.05, 0.5, 1]
  const edgeStops = [0.05, 0.65, 1]
  for (let py = 0; py < canvas.height; py++) {
    const y = ((py + 0.5) / canvas.height - 0.5) * (height + 18)
    const dy = height / 2 - Math.abs(y)
    for (let px = 0; px < canvas.width; px++) {
      const x = ((px + 0.5) / canvas.width - 0.5) * (width + 18)
      const dx = width / 2 - Math.abs(x)
      const along = Math.max(dx, dy)
      const across = Math.min(dx, dy)
      let distance = across
      let normalX = 0
      let normalY = 1
      if (along < arc.extent && across < inset + 0.92) {
        let low = 0
        let high = arc.x.length - 1
        while (high - low > 1) {
          const mid = (low + high) >> 1
          if ((arc.x[mid]! - along) * arc.cosine[mid]! + (across - arc.y[mid]!) * arc.sine[mid]! > 0) low = mid
          else high = mid
        }
        normalX = arc.sine[low]!
        normalY = arc.cosine[low]!
        distance = (along - arc.x[low]!) * normalX + (across - arc.y[low]!) * normalY
      }
      if (distance < -8.92) continue
      const u = (x * cos - y * sin) / w + 0.5
      const v = (x * sin + y * cos) / h + 0.5
      const at = (py * canvas.width + px) * 4
      if (distance >= 0) {
        const border = distance < rim
        const light = border ? edge : face
        const position = 0.5 + light.x * (u - 0.5) + light.y * (v - 0.5)
        paintRamp(pixels, at, border ? palette.rim : palette.face, border ? edgeStops : faceStops, position, border && selected ? reflection(u, v) : 0)
        continue
      }
      if (state === 'drag' && distance >= -1.15) {
        pixels.set([...tint, 255], at)
        continue
      }
      const fx = Math.sign(x) * (dx >= dy ? normalX : normalY)
      const fy = Math.sign(y) * (dx >= dy ? normalY : normalX)
      const nx = fx * cos - fy * sin
      const ny = fx * sin + fy * cos
      const amount = clamp(0.5 + 0.48 * ny + 0.09 * nx)
      const t = -distance / (large ? 1 : 0.65)
      const contact = (large ? 0.033 : 0.031) * (0.66 + 0.34 * amount) * bell(t / 0.71)
      const diffuse = (large ? 0.046 : 0.033) * (0.39 + 0.61 * amount) * bell((t - 0.40 * ny - 0.16 * nx + 0.16) / (1.81 + 1.14 * amount))
      const ambient = (large ? 0.01 : 0.008) * (0.45 + 0.55 * amount) * bell((t - 0.72 * ny + 0.48) / 4.6)
      const light = 1 - 0.16 * bell((u - 0.74) / 0.27) * bell((v - 0.98) / 0.21)
      const fade = clamp((8.8 + distance) / 2.7)
      pixels[at] = 33
      pixels[at + 1] = 43
      pixels[at + 2] = 57
      pixels[at + 3] = 255 * (contact + diffuse + ambient) * light * (0.98 + 0.045 * nx) * fade * fade * (3 - 2 * fade)
    }
  }
  context.putImageData(image, 0, 0)
  const surface = `url("${canvas.toDataURL()}")`
  if (surfaces.size >= 160) surfaces.delete(surfaces.keys().next().value!)
  surfaces.set(id, surface)
  return surface
}

const reducedEffects = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)')

function followsPointer(event: PointerEvent) {
  return event.pointerType !== 'touch' && !reducedEffects.matches && document.hasFocus()
}

export function aimControl(event: PointerEvent) {
  if (!followsPointer(event)) return
  const element = event.currentTarget as HTMLElement
  const rect = element.getBoundingClientRect()
  element.style.setProperty('--shine-x', `${100 * clamp((event.clientX - rect.left) / rect.width)}%`)
  element.style.setProperty('--shine-y', `${76 * clamp((event.clientY - rect.top) / rect.height)}%`)
}

export function aimKey(event: PointerEvent) {
  const key = event.currentTarget as HTMLElement
  const { width, height, rotation, contour } = key.dataset
  if (contour && width && height && key.style.getPropertyValue('--face-size') !== `${width}/${height}`) {
    const w = Number(width)
    const h = Number(height)
    const radius = Math.min(w, h) * (contour === 'candidate' ? 0.0743 : 0.0756) / (1 - Math.SQRT1_2)
    for (const [name, inset] of Object.entries({ face: 0, hover: 0.72, press: 0.96, selected: 1.32, match: 0.78 })) {
      const path = panelPath(w - 2 * inset, h - 2 * inset, [radius, radius, radius, radius], -inset, inset, 64)
      key.style.setProperty(`--${name}-clip`, `path("${path}")`)
    }
    key.style.setProperty('--face-size', `${width}/${height}`)
  }
  if (!followsPointer(event)) return
  const rect = key.getBoundingClientRect()
  const angle = Number(rotation ?? 0) * Math.PI / 180
  const u = event.clientX - rect.left - rect.width / 2
  const v = event.clientY - rect.top - rect.height / 2
  const x = Math.cos(angle) * u + Math.sin(angle) * v
  const y = Math.cos(angle) * v - Math.sin(angle) * u
  const nx = 2 * x / key.offsetWidth
  const ny = 2 * y / key.offsetHeight
  const distance = Math.max(Math.abs(nx), Math.abs(ny))
  if (distance < 0.05) return
  const lateral = Math.abs(nx) / (Math.abs(nx) + Math.abs(ny))
  key.style.setProperty('--aim-x', `${50 + 50 * nx / distance}%`)
  key.style.setProperty('--aim-y', `${50 + 50 * ny / distance}%`)
  key.style.setProperty('--aim-rx', `${69 - 46 * lateral}%`)
  key.style.setProperty('--aim-ry', `${23 + 42 * lateral}%`)
  key.style.setProperty('--aim-angle', `${180 + Math.atan2(x, -y) * 180 / Math.PI}deg`)
}
