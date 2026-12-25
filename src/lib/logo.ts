import raw from '../assets/img/logo.svg?raw'

function parseLogo(svg: string) {
  const attr = (tag: string, name: string) =>
    svg.match(new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]+)"`))?.[1] ?? ''
  return {
    url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    path: attr('path', 'd'),
    transform: attr('g', 'transform'),
    plate: {
      x: attr('rect', 'x'),
      y: attr('rect', 'y'),
      width: attr('rect', 'width'),
      height: attr('rect', 'height'),
    },
  }
}

export const RMK_LOGO = parseLogo(raw)
