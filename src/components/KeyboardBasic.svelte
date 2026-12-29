<script module lang='ts'>
  import type { KeyIcon } from '../lib/icons'
  import type { Cell, PlacedKey } from '../lib/picker-layout'
  import type { HidKeyCode, KeyAction } from '../rynk'
  import { keyGlyph } from '../lib/icons'
  import { hidLegend, hidName } from '../lib/keycode'
  import { pickerIcon } from '../lib/legend'
  import {
    MAIN_ROWS,
    NAV_CLUSTER,
    NUMPAD,
    NUMPAD_UNITS,
    rowWidth,
    span,
    PICKER_UNIT as U,
  } from '../lib/picker-layout'

  interface StaticKey {
    code: HidKeyCode
    label: string
    word: boolean
    side?: 'L' | 'R'
    title: string
    glyph?: ReturnType<typeof keyGlyph>
    iconSize: number
    sign: boolean
    style?: string
    action: KeyAction
  }

  type StaticCell = StaticKey | { gapPx: number }

  const keyByCode: Record<string, StaticKey> = Object.create(null)

  function escAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  }

  function escText(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  }

  function makeStaticKey(code: HidKeyCode, w = 1, h = 1, wide = false): StaticKey {
    const legend = hidLegend(code)
    const label = code === 'KpMinus'
      ? '−'
      : code === 'NumLock'
      ? 'Num'
      : code === 'Application'
      ? 'App'
      : legend.label === 'Gui'
      ? 'GUI'
      : legend.label
    const side = legend.qualifier === 'left' ? 'L' : legend.qualifier === 'right' ? 'R' : undefined
    const action: KeyAction = { Single: { Key: { Hid: code } } }
    const icon: KeyIcon | undefined = label === 'Shift' ? 'rmk:key-shift' : pickerIcon(action)
    const glyph = icon ? keyGlyph(icon) : undefined
    const iconSize = icon === 'rmk:key-space' ? 22 : icon?.startsWith('rmk:arrow') ? 14 : 16
    const width = wide ? 41 : span(w)
    const height = span(h)
    let style: string | undefined
    if (width !== 33 && height !== 33) style = `width:${width}px;height:${height}px`
    else if (width !== 33) style = `width:${width}px`
    else if (height !== 33) style = `height:${height}px`

    const entry: StaticKey = {
      code,
      label,
      word: label.length > 1,
      side,
      title: hidName(code),
      glyph,
      iconSize,
      sign: icon?.startsWith('rmk:key-') ?? false,
      style,
      action,
    }
    keyByCode[code] = entry
    return entry
  }

  function compileBlock(rows: Cell[][], wide = false): StaticCell[][] {
    return rows.map(row => row.map(cell => 'gap' in cell
      ? { gapPx: wide ? cell.gap * 44 - 3 : span(cell.gap) }
      : makeStaticKey(cell.code, cell.w, 1, wide)))
  }

  const STATIC_MAIN = compileBlock(MAIN_ROWS)
  const STATIC_NAV = compileBlock(NAV_CLUSTER, true)
  const STATIC_NUMPAD: (PlacedKey & { key: StaticKey })[] = NUMPAD.map(p => ({
    ...p,
    key: makeStaticKey(p.code, p.w, p.h),
  }))

  const GAP = 17
  const mainWidth = span(Math.max(...MAIN_ROWS.map(rowWidth)))
  const navWidth = 3 * 44 - 3
  const padWidth = span(NUMPAD_UNITS.w)
  const padHeight = span(NUMPAD_UNITS.h)
  const fullWidth = mainWidth + navWidth + padWidth + GAP * 2

  function keyHtml(k: StaticKey): string {
    const attrs = [
      'class="key-surface candidate-key"',
      k.style ? `style="${k.style}"` : '',
      'type="button"',
      `aria-label="${escAttr(k.title)}"`,
      k.glyph ? `title="${escAttr(k.title)}"` : '',
      'data-candidate=""',
      `data-code="${k.code}"`,
      k.sign ? 'data-sign="true"' : '',
      k.side ? `data-side="${k.side}"` : '',
      'data-state="rest"',
      `data-legend="${escAttr(k.label)}"`,
      'draggable="true"',
    ].filter(Boolean).join(' ')

    let body: string
    if (k.glyph) {
      const tr = k.glyph.transform ? ` transform="${k.glyph.transform}"` : ''
      const sw = k.glyph.strokeWidth !== undefined ? ` stroke-width="${k.glyph.strokeWidth}"` : ''
      body = `<span class="key-engraving"><svg aria-hidden="true" role="img" width="${k.iconSize}" height="${k.iconSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${k.glyph.path}"${tr}${sw}/></svg></span>`
    }
    else {
      const cls = k.word ? 'key-engraving key-letter key-word' : 'key-engraving key-letter'
      body = `<span class="${cls}">${escText(k.label)}</span>`
    }
    if (k.side) body += `<span class="key-side" aria-hidden="true">${k.side}</span>`
    return `<button ${attrs}>${body}</button>`
  }

  function blockHtml(cells: StaticCell[][]): string {
    let out = '<div class="flex flex-col gap-[3px]">'
    for (const row of cells) {
      out += '<div class="flex h-[33px] gap-[3px]">'
      for (const cell of row) {
        out += 'gapPx' in cell ? `<div style="width:${cell.gapPx}px"></div>` : keyHtml(cell)
      }
      out += '</div>'
    }
    return `${out}</div>`
  }

  let cachedKeyboardHtml: string | undefined
  function keyboardHtml(): string {
    if (!cachedKeyboardHtml) {
      let pad = `<div class="relative self-end" style="width:${padWidth}px;height:${padHeight}px"><span class="numpad-title">Numpad</span>`
      for (const item of STATIC_NUMPAD) {
        pad += `<div class="absolute" style="left:${item.x * U}px;top:${item.y * U}px">${keyHtml(item.key)}</div>`
      }
      pad += '</div>'
      cachedKeyboardHtml = `${blockHtml(STATIC_MAIN)}<div class="basic-auxiliary">${blockHtml(STATIC_NAV)}${pad}</div>`
    }
    return cachedKeyboardHtml
  }
</script>

<script lang='ts'>
  import { MediaQuery } from 'svelte/reactivity'
  import { drag } from '../lib/drag.svelte'
  import { aimKeyNode } from '../lib/key-reflection'

  interface Props {
    current?: HidKeyCode | null
    onpick: (code: HidKeyCode) => void
    dragAction?: (code: HidKeyCode) => KeyAction
  }

  const { onpick, current, dragAction }: Props = $props()

  let available = $state<number>()
  let resizing = $state(false)
  // Keep the navigation keys in place while the sidebar changes the available width.
  const stacked = new MediaQuery('(max-width: 950px)')
  const totalWidth = $derived(stacked.current ? mainWidth : fullWidth)
  const scale = $derived(Math.min(1, (available ?? fullWidth) / totalWidth))
  const scaling = $derived(resizing && !stacked.current && scale < 1)
  // Resolve the initial fit during layout, before ResizeObserver delivers its first width.
  const containerZoom = CSS.supports('zoom', 'min(1, round(nearest, 100cqi, 1px) / 1px)')
  const zoom = $derived(containerZoom && available === undefined ? `min(1, round(nearest, 100cqi, 1px) / ${totalWidth}px)` : scale)

  let activeBtn: HTMLButtonElement | undefined

  function syncCurrent(node: HTMLDivElement) {
    const nextBtn = current
      ? node.querySelector<HTMLButtonElement>(`[data-code="${current}"]`) ?? undefined
      : undefined
    if (activeBtn === nextBtn) return
    if (activeBtn) {
      activeBtn.removeAttribute('aria-current')
      activeBtn.dataset.state = 'rest'
    }
    if (nextBtn) {
      nextBtn.setAttribute('aria-current', 'true')
      nextBtn.dataset.state = 'match'
    }
    activeBtn = nextBtn
  }

  function mountKeys(node: HTMLDivElement) {
    node.innerHTML = keyboardHtml()
    return () => {
      activeBtn = undefined
      node.textContent = ''
    }
  }

  // Scale the painted keys during a resize, then rasterize the labels at their final zoom.
  function fit(node: HTMLElement) {
    let previous = 0
    let timer: ReturnType<typeof setTimeout>
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry!.contentRect.width)
      if (!width || width === previous) return
      available = width
      if (previous && !stacked.current && width < fullWidth) {
        resizing = true
        clearTimeout(timer)
        timer = setTimeout(() => (resizing = false), 64)
      }
      previous = width
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }

  function keyButton(target: EventTarget | null): HTMLButtonElement | null {
    return target instanceof Element ? target.closest<HTMLButtonElement>('.candidate-key') : null
  }

  function onpointerover(event: PointerEvent) {
    const btn = keyButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onpointermove(event: PointerEvent) {
    const btn = keyButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onpointerdown(event: PointerEvent) {
    const btn = keyButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onclick(event: MouseEvent) {
    const btn = keyButton(event.target)
    const code = btn?.dataset.code as HidKeyCode | undefined
    if (code) onpick(code)
  }

  function ondragstart(event: DragEvent) {
    const btn = keyButton(event.target)
    const code = btn?.dataset.code as HidKeyCode | undefined
    const entry = code ? keyByCode[code] : undefined
    if (!btn || !entry) return
    drag.start(dragAction ? dragAction(entry.code) : entry.action)
    btn.addEventListener('dragend', () => drag.end(), { once: true })
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class='basic-keyboard'
  data-scaling={scaling || undefined}
  {onpointerover}
  {onpointermove}
  {onpointerdown}
  {onclick}
  {ondragstart}
  {@attach fit}
>
  <div class='flex justify-center' style:height={scaling ? `${span(MAIN_ROWS.length) * scale}px` : undefined}>
    <div
      class='basic-layout'
      data-stacked={stacked.current || undefined}
      style:zoom={scaling ? 1 : zoom}
      style:transform={scaling ? `scale(${scale})` : undefined}
      style:width='{totalWidth}px'
      style:column-gap='{GAP}px'
      {@attach mountKeys}
      {@attach syncCurrent}
    ></div>
  </div>
</div>
