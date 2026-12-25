<script lang='ts'>
  import { prefersReducedMotion } from 'svelte/motion'
  import { theme } from '../lib/theme.svelte'

  interface Props {
    width?: number
  }

  const { width = 112 }: Props = $props()
  const uid = $props.id()

  // Expanded viewBox gives 14 units of optical crystal margin around logo.svg's 135.47 × 67.73 artwork.
  const VB = '-14 20 163.46667 95.73334'
  const T = 'translate(-19.054222,-58.146109)'
  const SHELL_W = 11.2
  const LOGO_PATH = 'm 23.587939,99.289137 v 53.171353 l 26.163846,-0.001 -0.0034,-0.007 12.563061,-5.34709 5.87e-4,5.36435 10.625705,-0.0262 0.417957,-0.37986 -0.400099,0.40546 35.476724,-6.03654 0.0952,6.01094 25.5387,-0.1161 -0.0554,-0.16551 0.0655,0.13456 15.91085,-6.36817 V 99.289217 Z m 2.922111,2.922113 h 29.883173 l 5.918052,5.84541 v 9.49805 l -5.114295,4.16468 5.114295,4.16465 v 13.29776 h -16.36633 v -12.64045 h -2.99534 V 139.1818 H 26.51005 Z m 38.723925,0 h 16.731288 l 4.383767,6.42947 h 0.876986 l 4.383768,-6.42947 h 16.731276 v 36.97054 H 93.217301 l 3.87234,-17.75473 -2.70362,-0.6573 -4.018194,18.41203 H 83.28046 l -4.018209,-18.41203 -2.7036,0.6573 3.872327,17.75473 H 65.233975 Z m 46.029795,0 h 16.43956 v 15.1976 c 0.0244,0.0243 2.88579,0 2.88579,0 l 0.0363,-15.12436 c 1.1e-4,-0.0419 16.43931,-0.0733 16.43931,-0.0733 v 14.24737 l -7.8179,4.09142 7.8179,3.94558 v 14.68621 h -16.36632 v -12.64045 h -2.99534 v 12.64045 h -16.43956 z m -68.021837,8.91399 c -0.146113,0 -0.231658,0.012 -0.256014,0.0363 -0.02443,0.0243 -0.03629,0.10992 -0.03629,0.25601 v 9.05986 c 0,0.14613 0.01199,0.23108 0.03629,0.25543 0.02431,0.0244 0.109912,0.0369 0.256014,0.0369 h 2.338054 c 0.146112,0 0.231058,-0.0126 0.255414,-0.0369 0.02431,-0.0243 0.03687,-0.10934 0.03687,-0.25543 v -9.05986 c 0,-0.14611 -0.01256,-0.23164 -0.03687,-0.25601 -0.02431,-0.0243 -0.109336,-0.0363 -0.255414,-0.0363 z'

  const SLICES = [
    { cls: 'lg-slice-7', stroke: 'back', lightOp: 0.90, darkOp: 0.84, fillOp: 0.85 },
    { cls: 'lg-slice-6', stroke: 'mid', lightOp: 0.54, darkOp: 0.44, fillOp: 0.58 },
    { cls: 'lg-slice-5', stroke: 'mid', lightOp: 0.46, darkOp: 0.36, fillOp: 0.50 },
    { cls: 'lg-slice-4', stroke: 'mid', lightOp: 0.42, darkOp: 0.32, fillOp: 0.44 },
    { cls: 'lg-slice-3', stroke: 'mid', lightOp: 0.38, darkOp: 0.30, fillOp: 0.38 },
    { cls: 'lg-slice-2', stroke: 'mid', lightOp: 0.42, darkOp: 0.34, fillOp: 0.34 },
    { cls: 'lg-slice-1', stroke: 'front', lightOp: 0.64, darkOp: 0.54, fillOp: 0.30 },
  ] as const

  const dark = $derived(theme.value === 'dark')
  const boxW = $derived(Math.round(width * (163.46667 / 135.46667)))
  const boxH = $derived(Math.round(boxW * (95.73334 / 163.46667)))
  const marginY = $derived(-Math.round((boxH - width / 2) / 2))
  const marginX = $derived(-Math.round((boxW - width) / 2))
  const wallFill = $derived(dark ? 'rgba(175, 212, 250, 0.11)' : 'rgba(195, 218, 240, 0.17)')

  let active = $state(false)
  let rx = $state('0deg')
  let ry = $state('0deg')
  let sx = $state('0px')
  let sy = $state('0px')
  let gxU = $state('-14px')
  let gyU = $state('-10px')
  let sxBand = $state('-10px')

  function id(name: string) {
    return `${uid}-${name}`
  }

  function sliceStroke(kind: 'back' | 'mid' | 'front') {
    if (kind === 'back') return `url(#${id(dark ? 'prism-back-dark' : 'prism-back-light')})`
    if (kind === 'mid') return `url(#${id(dark ? 'prism-mid-dark' : 'prism-mid-light')})`
    return `url(#${id(dark ? 'rim-dark' : 'rim-light')})`
  }

  function trackPointer(node: HTMLElement) {
    const onMove = (event: PointerEvent) => {
      if (prefersReducedMotion.current) return
      const rect = node.getBoundingClientRect()
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2))
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2))
      active = true
      rx = `${(-ny * 19).toFixed(2)}deg`
      ry = `${(nx * 24).toFixed(2)}deg`
      sx = `${(-nx * 10).toFixed(2)}px`
      sy = `${(-ny * 6.5).toFixed(2)}px`
      gxU = `${(nx * 74).toFixed(1)}px`
      gyU = `${(ny * 36).toFixed(1)}px`
      sxBand = `${(nx * 88).toFixed(1)}px`
    }
    const onLeave = () => {
      active = false
      rx = '0deg'
      ry = '0deg'
      sx = '0px'
      sy = '0px'
      gxU = '-14px'
      gyU = '-10px'
      sxBand = '-10px'
    }
    node.addEventListener('pointermove', onMove)
    node.addEventListener('pointerleave', onLeave)
    return () => {
      node.removeEventListener('pointermove', onMove)
      node.removeEventListener('pointerleave', onLeave)
    }
  }
</script>

<span
  class='lg-stage'
  role='img'
  aria-label='RMK'
  data-active={active || undefined}
  style:width='{boxW}px'
  style:height='{boxH}px'
  style:margin='{marginY}px {marginX}px'
  style:--rx={rx}
  style:--ry={ry}
  style:--sx={sx}
  style:--sy={sy}
  style:--gx-u={gxU}
  style:--gy-u={gyU}
  style:--sx-band={sxBand}
  {@attach trackPointer}
>
  <svg width='0' height='0' class='absolute' aria-hidden='true'>
    <defs>
      <linearGradient id={id('rmk-grad')} x1='87.649422' y1='74.737541' x2='87.649422' y2='107.4454' gradientUnits='userSpaceOnUse' gradientTransform='matrix(1.1521252,0,0,1.1521252,-14.337192,14.844407)'>
        <stop offset='0' stop-color='#ffffb2' />
        <stop offset='0.32869038' stop-color='#ffff79' />
        <stop offset='0.52707392' stop-color='#ffc553' />
        <stop offset='0.70616388' stop-color='#ff8f5b' />
        <stop offset='1' stop-color='#ff41af' />
      </linearGradient>

      <linearGradient id={id('prism-back-light')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#8ab6dc' />
        <stop offset='28%' stop-color='#dbeeff' />
        <stop offset='56%' stop-color='#ffd088' />
        <stop offset='82%' stop-color='#ff93ce' />
        <stop offset='100%' stop-color='#8dcaf2' />
      </linearGradient>
      <linearGradient id={id('prism-mid-light')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#c4ddf2' />
        <stop offset='42%' stop-color='#9cb7d2' />
        <stop offset='76%' stop-color='#eab8d4' />
        <stop offset='100%' stop-color='#b4cde4' />
      </linearGradient>
      <linearGradient id={id('prism-back-dark')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#a8dcff' />
        <stop offset='30%' stop-color='#ffffff' />
        <stop offset='60%' stop-color='#ffc876' />
        <stop offset='85%' stop-color='#ff84cb' />
        <stop offset='100%' stop-color='#8ad0ff' />
      </linearGradient>
      <linearGradient id={id('prism-mid-dark')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#9cc6ec' />
        <stop offset='50%' stop-color='#5d7592' />
        <stop offset='82%' stop-color='#c582b3' />
        <stop offset='100%' stop-color='#88b4dc' />
      </linearGradient>

      <linearGradient id={id('rim-light')} x1='10%' y1='0%' x2='90%' y2='100%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0.95' />
        <stop offset='28%' stop-color='#cce6ff' stop-opacity='0.65' />
        <stop offset='56%' stop-color='#87a4c0' stop-opacity='0.46' />
        <stop offset='84%' stop-color='#ffbfe2' stop-opacity='0.52' />
        <stop offset='100%' stop-color='#ffffff' stop-opacity='0.92' />
      </linearGradient>
      <linearGradient id={id('rim-dark')} x1='10%' y1='0%' x2='90%' y2='100%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0.96' />
        <stop offset='30%' stop-color='#c8e7ff' stop-opacity='0.64' />
        <stop offset='58%' stop-color='#69809c' stop-opacity='0.40' />
        <stop offset='85%' stop-color='#ff9dd2' stop-opacity='0.58' />
        <stop offset='100%' stop-color='#e8f6ff' stop-opacity='0.90' />
      </linearGradient>

      <linearGradient id={id('outer-edge-light')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#6b89a6' stop-opacity='0.42' />
        <stop offset='38%' stop-color='#ffffff' stop-opacity='0.90' />
        <stop offset='72%' stop-color='#6e8ba8' stop-opacity='0.38' />
        <stop offset='100%' stop-color='#8eaac6' stop-opacity='0.50' />
      </linearGradient>
      <linearGradient id={id('outer-edge-dark')} x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0.62' />
        <stop offset='45%' stop-color='#96c2eb' stop-opacity='0.28' />
        <stop offset='82%' stop-color='#ffa9d8' stop-opacity='0.36' />
        <stop offset='100%' stop-color='#d8eeff' stop-opacity='0.58' />
      </linearGradient>

      <linearGradient id={id('caustic-grad')} x1='0%' y1='20%' x2='100%' y2='80%'>
        <stop offset='0%' stop-color='#ffe266' />
        <stop offset='46%' stop-color='#ff9957' />
        <stop offset='100%' stop-color='#ff49b5' />
      </linearGradient>

      <!-- Outer crystal ring only: knocks out RMK letters so glass specular never washes original colors. -->
      <mask id={id('glass-ring')}>
        <rect x='-14' y='20' width='164' height='96' fill='#000' />
        <g transform={T}>
          <path d={LOGO_PATH} fill='#fff' stroke='#fff' stroke-width={SHELL_W} stroke-linejoin='round' />
          <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill='#000' />
          <path d={LOGO_PATH} fill='#000' />
        </g>
      </mask>

      <mask id={id('outer-shell')}>
        <rect x='-14' y='20' width='164' height='96' fill='#000' />
        <g transform={T}>
          <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill='#fff' />
          <path d={LOGO_PATH} fill='#fff' stroke='#fff' stroke-width={SHELL_W} stroke-linejoin='round' />
        </g>
      </mask>

      <radialGradient id={id('spot-grad')} cx='50%' cy='50%' r='50%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0.92' />
        <stop offset='45%' stop-color='#d8f2ff' stop-opacity='0.42' />
        <stop offset='100%' stop-color='#ffffff' stop-opacity='0' />
      </radialGradient>

      <linearGradient id={id('streak-grad')} x1='0%' y1='0%' x2='100%' y2='0%'>
        <stop offset='0%' stop-color='#ffffff' stop-opacity='0' />
        <stop offset='42%' stop-color='#ffffff' stop-opacity='0.78' />
        <stop offset='56%' stop-color='#d2eeff' stop-opacity='0.34' />
        <stop offset='100%' stop-color='#ffffff' stop-opacity='0' />
      </linearGradient>

      <filter id={id('liquid-bevel')} x='-15%' y='-15%' width='130%' height='130%'>
        <feGaussianBlur in='SourceAlpha' stdDeviation='2.1' result='heightmap' />
        <feSpecularLighting in='heightmap' surfaceScale='6.0' specularConstant='1.35' specularExponent='36' lighting-color='#ffffff' result='specTop'>
          <feDistantLight azimuth='232' elevation='48' />
        </feSpecularLighting>
        <feSpecularLighting in='heightmap' surfaceScale='4.4' specularConstant='0.92' specularExponent='26' lighting-color='#bae6ff' result='specBot'>
          <feDistantLight azimuth='52' elevation='34' />
        </feSpecularLighting>
        <feComposite in='specTop' in2='SourceAlpha' operator='in' result='specTopClip' />
        <feComposite in='specBot' in2='SourceAlpha' operator='in' result='specBotClip' />
        <feBlend in='specTopClip' in2='specBotClip' mode='screen' />
      </filter>
    </defs>
  </svg>

  <svg class='lg-shadow-plane' viewBox={VB} aria-hidden='true'>
    <g transform={T} class='lg-ambient-shadow'>
      <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill={dark ? '#000' : '#1b314a'} />
      <path d={LOGO_PATH} fill={dark ? '#000' : '#1b314a'} stroke={dark ? '#000' : '#1b314a'} stroke-width={SHELL_W} stroke-linejoin='round' />
    </g>
    <g transform={T} class='lg-caustic'>
      <rect x='28' y='106' width='117' height='32' rx='8' fill={`url(#${id('caustic-grad')})`} />
    </g>
  </svg>

  <span class='lg-body'>
    {#each SLICES as slice (slice.cls)}
      <svg class={slice.cls} viewBox={VB} aria-hidden='true'>
        <g transform={T}>
          <path d={LOGO_PATH} fill='none' stroke={sliceStroke(slice.stroke)} stroke-opacity={dark ? slice.darkOp : slice.lightOp} stroke-width={SHELL_W} stroke-linejoin='round' />
          <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill={wallFill} fill-opacity={slice.fillOp} />
          <path d={LOGO_PATH} fill={wallFill} fill-opacity={slice.fillOp} />
        </g>
      </svg>
    {/each}

    <svg class='lg-core' viewBox={VB} aria-hidden='true'>
      <g transform={T}>
        <path d={LOGO_PATH} fill='none' stroke={`url(#${id(dark ? 'outer-edge-dark' : 'outer-edge-light')})`} stroke-width={SHELL_W + 1.5} stroke-linejoin='round' />
        <path d={LOGO_PATH} fill='none' stroke={dark ? 'rgba(210,234,255,0.16)' : 'rgba(232,244,255,0.34)'} stroke-width={SHELL_W} stroke-linejoin='round' />
        <path d={LOGO_PATH} fill='none' stroke={sliceStroke('front')} stroke-width={SHELL_W} stroke-linejoin='round' stroke-opacity='0.24' />
        <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill={`url(#${id('rmk-grad')})`} />
        <path d={LOGO_PATH} fill='#000000' />
      </g>
    </svg>

    <svg class='lg-bevel' viewBox={VB} aria-hidden='true'>
      <g mask={`url(#${id('glass-ring')})`}>
        <g transform={T} filter={`url(#${id('liquid-bevel')})`} opacity={dark ? 0.96 : 0.92}>
          <rect x='24.753042' y='99.823174' width='124.06902' height='41.639599' fill='#fff' />
          <path d={LOGO_PATH} fill='#fff' stroke='#fff' stroke-width={SHELL_W} stroke-linejoin='round' />
        </g>
        <ellipse class='lg-glint-spot' cx='68' cy='68' rx='46' ry='32' fill={`url(#${id('spot-grad')})`} />
      </g>
      <g mask={`url(#${id('outer-shell')})`}>
        <rect class='lg-hover-band' x='48' y='20' width='38' height='96' fill={`url(#${id('streak-grad')})`} />
      </g>
    </svg>
  </span>
</span>
