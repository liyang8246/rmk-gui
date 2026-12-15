<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { devicePixelRatio } from 'svelte/reactivity/window'
  import { panelPath } from '../lib/key-contour'
  import { shadowBands, shadowPadding } from '../lib/shadow-bands'

  const { split = false }: { split?: boolean } = $props()
  const id = $props.id()
  const ambient = { blur: 4.8, shift: 1.35, spread: 0, opacity: 0.12 }
  const diffuse = { blur: 1.65, shift: 0.76, spread: -0.36, opacity: 0.062 }
  const shadows = [
    { blur: 4.28, shift: 2.25, spread: -1.26, opacity: 0.128 },
    diffuse,
    { blur: 0.49, shift: 0.08, spread: 0.85, opacity: 0.058 },
    { blur: 0, shift: 0, spread: 0.5, opacity: 0.066 },
  ]

  let frame = $state('')
  let turn = $state(0)
  let shade = $state(0)
  let panels = $state.raw<{ path: string, transform: string }[]>([])
  let contours = $state.raw<string[]>([])

  // Other rasterizers can round pixels differently at a filter boundary.
  const macOS = import.meta.env.TAURI_ENV_PLATFORM === 'darwin'
  let bands = $state.raw<ReturnType<typeof shadowBands>>([])
  const edges = $derived(macOS && devicePixelRatio.current === 2 ? bands : [])
  const edgeShadow = $derived(split ? ambient : diffuse)

  function observe(svg: SVGSVGElement) {
    const host = svg.parentElement!
    const panes = Array.from(host.querySelectorAll<HTMLElement>('.desktop-pane'))
    let previous = ''
    const update = () => {
      const rect = host.getBoundingClientRect()
      const bounds = panes.map(pane => pane.getBoundingClientRect())
      const style = getComputedStyle(host)
      const px = (name: string) => Number.parseFloat(style.getPropertyValue(name))
      const margin = px('--frame-inset')
      const outer = px('--frame-radius')
      const corner = split ? px('--pair-radius') : px('--join-radius')
      const end = split ? outer + margin - px('--pair-inset') : outer
      const geometry = [rect.width, rect.height, margin, outer, corner, end]
      for (const box of bounds) geometry.push(box.left - rect.left, box.top - rect.top, box.width, box.height)
      const key = geometry.join('/')
      if (key === previous) return
      previous = key

      // Reading frame here would make the attachment resubscribe on every resize.
      const outline = panelPath(rect.width, rect.height, [outer, outer, outer, outer], margin)
      host.style.clipPath = `path("${outline}")`
      frame = outline
      turn = Math.min(0.16, (outer + margin) / rect.height)
      if (macOS) bands = shadowBands(rect, bounds)
      panels = bounds.map(({ left, top, width, height }, index) => {
        const radii = [corner, end, end, corner]
        if (split) radii[index === 0 ? 2 : 1] = corner
        const path = panelPath(width, height, radii)
        panes[index]!.style.clipPath = `path("${path}")`
        if (!split) {
          shade = Math.min(14 / height, 0.32)
          contours = shadows.map(({ spread }) => panelPath(width + 2 * spread, height + 2 * spread, radii, spread))
        }
        return { path, transform: `translate(${left - rect.left} ${top - rect.top})` }
      })
    }
    const observer = new ResizeObserver(update)
    observer.observe(host)
    for (const pane of panes) observer.observe(pane)
    update()
    return () => {
      observer.disconnect()
      for (const pane of panes) pane.style.removeProperty('clip-path')
    }
  }
</script>

<svg class='pane-shadows' aria-hidden='true' {@attach observe}>
  {#snippet filtered(draw: Snippet<[string]>, fallback: string)}
    {#each edges as edge (edge.side)}
      <g clip-path='url(#{id}-clip-{edge.side})'>
        {@render draw(`url(#${id}-blur-${edge.side})`)}
      </g>
    {:else}
      {@render draw(fallback)}
    {/each}
  {/snippet}
  <defs>
    {#each edges as edge (edge.side)}
      <clipPath id='{id}-clip-{edge.side}'>
        <rect x={edge.x} y={edge.y} width={edge.width} height={edge.height} />
      </clipPath>
      <filter
        id='{id}-blur-{edge.side}' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'
        x={edge.x - shadowPadding + edgeShadow.spread}
        y={edge.y - shadowPadding + edgeShadow.spread - edgeShadow.shift}
        width={edge.width + 2 * shadowPadding}
        height={edge.height + 2 * shadowPadding}
      >
        <feGaussianBlur stdDeviation={edgeShadow.blur} />
      </filter>
    {/each}
  </defs>
  {#if split}
    <defs>
      <g id='{id}-shape'>
        {#each panels as panel (panel.transform)}
          <path d={panel.path} transform={panel.transform} />
        {/each}
      </g>
      <filter id='{id}-ambient' x='-15%' y='-15%' width='130%' height='130%' color-interpolation-filters='sRGB'>
        <feGaussianBlur stdDeviation={ambient.blur} />
      </filter>
      <filter id='{id}-contact' x='-5%' y='-5%' width='110%' height='110%' color-interpolation-filters='sRGB'>
        <feGaussianBlur stdDeviation='0.72' />
      </filter>
      <linearGradient id='{id}-rim' x1='0' y1='0' x2='0' y2='1'>
        <stop offset='0' stop-color='#353535' stop-opacity='0.068' />
        <stop offset='0.2' stop-color='#353535' stop-opacity='0.077' />
        <stop offset='1' stop-color='#353535' stop-opacity='0.079' />
      </linearGradient>
    </defs>
    {#snippet ambientShadow(filter: string)}
      <g transform='translate(0 {ambient.shift})' {filter} opacity={ambient.opacity}>
        <use href='#{id}-shape' fill='#383838' />
      </g>
    {/snippet}
    {@render filtered(ambientShadow, `url(#${id}-ambient)`)}
    <g transform='translate(0 0.46)' filter='url(#{id}-contact)' opacity='0.091'>
      <use href='#{id}-shape' fill='#353535' stroke='#353535' stroke-width='1.5' stroke-linejoin='round' />
    </g>
    <use href='#{id}-shape' fill='none' stroke='url(#{id}-rim)' stroke-width='1' stroke-linejoin='round' />
  {:else if panels[0]}
    <defs>
      <linearGradient id='{id}-shade' x1='0' y1='0' x2='0' y2='1'>
        <stop offset='0' stop-color='#253547' stop-opacity='0.72' />
        <stop offset={shade} stop-color='#253547' stop-opacity='0.94' />
        <stop offset={1 - shade} stop-color='#253547' />
        <stop offset='1' stop-color='#253547' />
      </linearGradient>
      {#each shadows as shadow (shadow.blur)}
        {#if shadow.blur}
          <filter id='{id}-blur-{shadow.blur}' x='-50%' y='-50%' width='200%' height='200%' color-interpolation-filters='sRGB'>
            <feGaussianBlur stdDeviation={shadow.blur} />
          </filter>
        {/if}
      {/each}
      <filter id='{id}-tint' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>
        <feColorMatrix type='matrix' values='0 0 0 0 .145 0 0 0 0 .208 0 0 0 0 .278 -1.17 0 0 0 1.17' />
      </filter>
    </defs>
    <g filter='url(#{id}-tint)'>
      <rect width='100%' height='100%' fill='white' />
      <g transform={panels[0].transform}>
        {#each shadows as shadow, index (shadow.blur)}
          {#snippet shadowPath(filter?: string)}
            <path
              transform='translate({-shadow.spread} {shadow.shift - shadow.spread})'
              d={contours[index]}
              fill='url(#{id}-shade)'
              fill-opacity={shadow.opacity}
              {filter}
            />
          {/snippet}
          {#if shadow === diffuse}
            {@render filtered(shadowPath, `url(#${id}-blur-${shadow.blur})`)}
          {:else}
            {@render shadowPath(shadow.blur ? `url(#${id}-blur-${shadow.blur})` : undefined)}
          {/if}
        {/each}
      </g>
    </g>
  {/if}
</svg>
<svg class='frame-light' aria-hidden='true'>
  <defs>
    <linearGradient id='{id}-frame' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0' stop-color='white' stop-opacity='0.98' />
      <stop offset={turn} stop-color='white' stop-opacity='0.67' />
      <stop offset='0.42' stop-color='white' stop-opacity='0.51' />
      <stop offset='0.83' stop-color='white' stop-opacity='0.67' />
      <stop offset={1 - turn} stop-color='white' stop-opacity='0.43' />
      <stop offset='1' stop-color='#253547' stop-opacity='0.088' />
    </linearGradient>
  </defs>
  <path d={frame} fill='none' stroke='url(#{id}-frame)' stroke-linejoin='round' stroke-width='1.9' />
</svg>
