<script lang='ts'>
  import { RMK_LOGO } from '../lib/logo'
  import { theme } from '../lib/theme.svelte'

  const uid = $props.id()

  // Expanded viewBox gives 14 units of optical crystal margin around logo.svg's 135.47 × 67.73 artwork.
  const VB = '-14 20 163.46667 95.73334'
  const SHELL_W = 11.2
  const POINTER_VARS = ['--rx', '--ry', '--sx', '--sy', '--gx-u', '--gy-u', '--sx-band'] as const
  const REDUCED_QUERY = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)'

  const dark = $derived(theme.value === 'dark')
  const wallFill = $derived(dark ? 'rgba(175, 212, 250, 0.12)' : 'rgba(195, 218, 240, 0.18)')

  function id(name: string) {
    return `${uid}-${name}`
  }

  function trackPointer(node: HTMLElement) {
    const reducedEffects = matchMedia(REDUCED_QUERY)
    let frame: number | undefined
    let latest: PointerEvent | null = null

    const paint = () => {
      frame = undefined
      const event = latest
      if (!event) return
      const rect = node.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2))
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2))
      node.dataset.active = ''
      node.style.setProperty('--rx', `${(-ny * 19).toFixed(2)}deg`)
      node.style.setProperty('--ry', `${(nx * 24).toFixed(2)}deg`)
      node.style.setProperty('--sx', `${(-nx * 10).toFixed(2)}px`)
      node.style.setProperty('--sy', `${(-ny * 6.5).toFixed(2)}px`)
      node.style.setProperty('--gx-u', `${(nx * 74).toFixed(1)}px`)
      node.style.setProperty('--gy-u', `${(ny * 36).toFixed(1)}px`)
      node.style.setProperty('--sx-band', `${(nx * 88).toFixed(1)}px`)
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || reducedEffects.matches || !document.hasFocus()) return
      latest = event
      if (frame === undefined) frame = requestAnimationFrame(paint)
    }

    const reset = () => {
      latest = null
      if (frame !== undefined) {
        cancelAnimationFrame(frame)
        frame = undefined
      }
      delete node.dataset.active
      for (const prop of POINTER_VARS) node.style.removeProperty(prop)
    }

    node.addEventListener('pointermove', onMove)
    node.addEventListener('pointerleave', reset)
    node.addEventListener('pointercancel', reset)
    window.addEventListener('blur', reset)
    return () => {
      reset()
      node.removeEventListener('pointermove', onMove)
      node.removeEventListener('pointerleave', reset)
      node.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
    }
  }
</script>

<span data-part='stage' role='img' aria-label='RMK' {@attach trackPointer}>
  <svg width='0' height='0' class='absolute' aria-hidden='true'>
    <defs>
      <path id={id('shape')} d={RMK_LOGO.path} />
      <rect id={id('plate')} {...RMK_LOGO.plate} />

      <linearGradient id={id('prism-back')} x1='0%' y1='0%' x2='100%' y2='100%'>
        {#if dark}
          <stop offset='0%' stop-color='#a8dcff' />
          <stop offset='30%' stop-color='#ffffff' />
          <stop offset='60%' stop-color='#ffc876' />
          <stop offset='85%' stop-color='#ff84cb' />
          <stop offset='100%' stop-color='#8ad0ff' />
        {:else}
          <stop offset='0%' stop-color='#8ab6dc' />
          <stop offset='28%' stop-color='#dbeeff' />
          <stop offset='56%' stop-color='#ffd088' />
          <stop offset='82%' stop-color='#ff93ce' />
          <stop offset='100%' stop-color='#8dcaf2' />
        {/if}
      </linearGradient>

      <linearGradient id={id('rim')} x1='10%' y1='0%' x2='90%' y2='100%'>
        {#if dark}
          <stop offset='0%' stop-color='#ffffff' stop-opacity='0.96' />
          <stop offset='30%' stop-color='#c8e7ff' stop-opacity='0.64' />
          <stop offset='58%' stop-color='#69809c' stop-opacity='0.40' />
          <stop offset='85%' stop-color='#ff9dd2' stop-opacity='0.58' />
          <stop offset='100%' stop-color='#e8f6ff' stop-opacity='0.90' />
        {:else}
          <stop offset='0%' stop-color='#ffffff' stop-opacity='0.95' />
          <stop offset='28%' stop-color='#cce6ff' stop-opacity='0.65' />
          <stop offset='56%' stop-color='#87a4c0' stop-opacity='0.46' />
          <stop offset='84%' stop-color='#ffbfe2' stop-opacity='0.52' />
          <stop offset='100%' stop-color='#ffffff' stop-opacity='0.92' />
        {/if}
      </linearGradient>

      <linearGradient id={id('outer-edge')} x1='0%' y1='0%' x2='100%' y2='100%'>
        {#if dark}
          <stop offset='0%' stop-color='#ffffff' stop-opacity='0.62' />
          <stop offset='45%' stop-color='#96c2eb' stop-opacity='0.28' />
          <stop offset='82%' stop-color='#ffa9d8' stop-opacity='0.36' />
          <stop offset='100%' stop-color='#d8eeff' stop-opacity='0.58' />
        {:else}
          <stop offset='0%' stop-color='#6b89a6' stop-opacity='0.42' />
          <stop offset='38%' stop-color='#ffffff' stop-opacity='0.90' />
          <stop offset='72%' stop-color='#6e8ba8' stop-opacity='0.38' />
          <stop offset='100%' stop-color='#8eaac6' stop-opacity='0.50' />
        {/if}
      </linearGradient>

      <linearGradient id={id('caustic')} x1='0%' y1='20%' x2='100%' y2='80%'>
        <stop offset='0%' stop-color='#ffe266' />
        <stop offset='46%' stop-color='#ff9957' />
        <stop offset='100%' stop-color='#ff49b5' />
      </linearGradient>

      <radialGradient id={id('spot')} cx='50%' cy='50%' r='50%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0.92' />
        <stop offset='45%' stop-color='#d8f2ff' stop-opacity='0.42' />
        <stop offset='100%' stop-color='#ffffff' stop-opacity='0' />
      </radialGradient>

      <linearGradient id={id('streak')} x1='0%' y1='0%' x2='100%' y2='0%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0' />
        <stop offset='42%' stop-color='#ffffff' stop-opacity='0.78' />
        <stop offset='56%' stop-color='#d2eeff' stop-opacity='0.34' />
        <stop offset='100%' stop-color='#ffffff' stop-opacity='0' />
      </linearGradient>

      <!-- Outer crystal ring only: knocks out RMK letters so glass specular never washes original colors. -->
      <mask id={id('glass-ring')}>
        <rect x='-14' y='20' width='164' height='96' fill='#000' />
        <g transform={RMK_LOGO.transform}>
          <use href={`#${id('shape')}`} fill='#fff' stroke='#fff' stroke-width={SHELL_W} stroke-linejoin='round' />
          <use href={`#${id('plate')}`} fill='#000' />
          <use href={`#${id('shape')}`} fill='#000' />
        </g>
      </mask>

      <mask id={id('outer-shell')}>
        <rect x='-14' y='20' width='164' height='96' fill='#000' />
        <g transform={RMK_LOGO.transform}>
          <use href={`#${id('plate')}`} fill='#fff' />
          <use href={`#${id('shape')}`} fill='#fff' stroke='#fff' stroke-width={SHELL_W} stroke-linejoin='round' />
        </g>
      </mask>
    </defs>
  </svg>

  <svg data-part='shadow' viewBox={VB} aria-hidden='true'>
    <g transform={RMK_LOGO.transform} data-part='ambient'>
      <use href={`#${id('plate')}`} fill={dark ? '#000' : '#1b314a'} />
      <use href={`#${id('shape')}`} fill={dark ? '#000' : '#1b314a'} stroke={dark ? '#000' : '#1b314a'} stroke-width={SHELL_W} stroke-linejoin='round' />
    </g>
    <g transform={RMK_LOGO.transform} data-part='caustic'>
      <rect x='28' y='106' width='117' height='32' rx='8' fill={`url(#${id('caustic')})`} />
    </g>
  </svg>

  <span data-part='body'>
    <svg data-part='back' viewBox={VB} aria-hidden='true'>
      <g transform={RMK_LOGO.transform}>
        <use href={`#${id('shape')}`} fill='none' stroke={`url(#${id('prism-back')})`} stroke-opacity={dark ? 0.84 : 0.90} stroke-width={SHELL_W} stroke-linejoin='round' />
        <use href={`#${id('plate')}`} fill={wallFill} fill-opacity='0.85' />
        <use href={`#${id('shape')}`} fill={wallFill} fill-opacity='0.85' />
      </g>
    </svg>

    <svg data-part='mid' viewBox={VB} aria-hidden='true'>
      <g transform={RMK_LOGO.transform}>
        <use href={`#${id('shape')}`} fill='none' stroke={`url(#${id('rim')})`} stroke-opacity={dark ? 0.42 : 0.52} stroke-width={SHELL_W} stroke-linejoin='round' />
        <use href={`#${id('plate')}`} fill={wallFill} fill-opacity='0.48' />
        <use href={`#${id('shape')}`} fill={wallFill} fill-opacity='0.48' />
      </g>
    </svg>

    <svg data-part='front' viewBox={VB} aria-hidden='true'>
      <g transform={RMK_LOGO.transform}>
        <use href={`#${id('shape')}`} fill='none' stroke={`url(#${id('outer-edge')})`} stroke-width={SHELL_W + 1.5} stroke-linejoin='round' />
        <use href={`#${id('shape')}`} fill='none' stroke={dark ? 'rgba(210,234,255,0.16)' : 'rgba(232,244,255,0.34)'} stroke-width={SHELL_W} stroke-linejoin='round' />
        <use href={`#${id('shape')}`} fill='none' stroke={`url(#${id('rim')})`} stroke-width={SHELL_W} stroke-linejoin='round' stroke-opacity='0.28' />
      </g>
      <image href={RMK_LOGO.url} x='0' y='34' width='135.46667' height='67.73334' />
      <g mask={`url(#${id('glass-ring')})`}>
        <g transform={RMK_LOGO.transform}>
          <use href={`#${id('shape')}`} fill='none' stroke={`url(#${id('rim')})`} stroke-width={SHELL_W - 2.6} stroke-linejoin='round' stroke-opacity={dark ? 0.72 : 0.68} />
        </g>
        <ellipse data-part='glint' cx='68' cy='68' rx='46' ry='32' fill={`url(#${id('spot')})`} />
      </g>
      <g mask={`url(#${id('outer-shell')})`}>
        <rect data-part='band' x='48' y='20' width='38' height='96' fill={`url(#${id('streak')})`} />
      </g>
    </svg>
  </span>
</span>

<style>
  [data-part='stage'] {
    --rx: 0deg;
    --ry: 0deg;
    --sx: 0px;
    --sy: 0px;
    --lift: 0px;
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 135px;
    height: 79px;
    margin: -12px;
    perspective: 420px;
    user-select: none;
    cursor: default;
    overflow: visible;
  }

  [data-part='body'] {
    position: relative;
    display: grid;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
    transform: translateY(var(--lift)) rotateX(var(--rx)) rotateY(var(--ry));
    transition: transform 320ms cubic-bezier(0.2, 0.78, 0.24, 1);
  }

  [data-part='stage']:global([data-active]) [data-part='body'] { transition: transform 75ms ease-out; }
  [data-part='body'] > svg { grid-area: 1 / 1; width: 100%; height: 100%; pointer-events: none; overflow: visible; }

  [data-part='shadow'] {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transform: translate3d(var(--sx), calc(12px + var(--sy)), 0) scale(0.90, 0.56);
    transition: transform 320ms cubic-bezier(0.2, 0.78, 0.24, 1), opacity 280ms ease;
    overflow: visible;
  }

  [data-part='ambient'] { filter: blur(6px); opacity: 0.19; }
  :global(.dark) [data-part='ambient'] { filter: blur(7.5px); opacity: 0.62; }

  [data-part='caustic'] { filter: blur(6px); opacity: 0.36; mix-blend-mode: multiply; }
  :global(.dark) [data-part='caustic'] { filter: blur(8.5px); opacity: 0.44; mix-blend-mode: screen; }

  [data-part='back'] { transform: translate3d(0px, 4.2px, -5.6px); }
  [data-part='mid'] { transform: translate3d(0px, 2.1px, -2.8px); }
  [data-part='front'] { transform: translateZ(0px); }

  [data-part='glint'] {
    transform: translate(var(--gx-u, -14px), var(--gy-u, -10px));
    transition: transform 240ms cubic-bezier(0.2, 0.72, 0.28, 1), opacity 220ms ease;
    mix-blend-mode: screen;
    opacity: 0.78;
  }

  [data-part='stage']:global([data-active]) [data-part='glint'] { transition: transform 65ms ease-out, opacity 220ms ease; }

  [data-part='band'] {
    transform: translateX(var(--sx-band, -10px)) skewX(-24deg);
    transition: transform 260ms cubic-bezier(0.2, 0.72, 0.28, 1), opacity 220ms ease;
    mix-blend-mode: screen;
    opacity: 0;
  }

  [data-part='stage']:global([data-active]) [data-part='band'] { transition: transform 70ms ease-out, opacity 220ms ease; }

  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    :global(.desktop-backplate:not([data-inactive])) [data-part='stage']:hover { --lift: -5px; }
    :global(.desktop-backplate:not([data-inactive])) [data-part='stage']:hover [data-part='shadow'] {
      transform: translate3d(var(--sx), calc(19px + var(--sy)), 0) scale(0.84, 0.48);
    }
    :global(.desktop-backplate:not([data-inactive])) [data-part='stage']:hover [data-part='glint'] { opacity: 1; }
    :global(.desktop-backplate:not([data-inactive])) [data-part='stage']:hover [data-part='band'] { opacity: 0.46; }
  }

  @media (prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
    :global(.desktop-backplate:not([data-inactive])) [data-part='stage']:hover { --lift: 0px; }
    [data-part='body'], [data-part='shadow'], [data-part='glint'], [data-part='band'] { transition: none; }
  }

  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
    [data-part='shadow'], [data-part='back'], [data-part='mid'], [data-part='front'] > g { display: none; }
  }
</style>
