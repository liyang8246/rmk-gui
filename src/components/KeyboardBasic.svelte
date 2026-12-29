<script module lang='ts'>
  import type { Cell } from '../lib/picker-layout'
  import type { HidKeyCode, KeyAction } from '../rynk'
  import { hidEntry } from '../lib/keycatalog'
  import { keyHtml, markCurrent } from '../lib/picker-keys'
  import { MAIN_ROWS, NAV_CLUSTER, NUMPAD, NUMPAD_UNITS, rowWidth, span, PICKER_UNIT as U } from '../lib/picker-layout'

  const GAP = 17
  const mainWidth = span(Math.max(...MAIN_ROWS.map(rowWidth)))
  const padWidth = span(NUMPAD_UNITS.w)
  const padHeight = span(NUMPAD_UNITS.h)
  const fullWidth = mainWidth + (3 * 44 - 3) + padWidth + GAP * 2
  const labels: Partial<Record<HidKeyCode, string>> = { KpMinus: '−', NumLock: 'Num', Application: 'App' }

  function key(code: HidKeyCode, width: number, height = 33) {
    const entry = hidEntry(code)
    const label = labels[code] ?? (entry.label === 'Gui' ? 'GUI' : entry.label)
    return keyHtml(entry, label, width, height, 'code')
  }

  function block(rows: Cell[][], wide = false) {
    let html = '<div class="flex flex-col gap-[3px]">'
    for (const row of rows) {
      html += '<div class="flex h-[33px] gap-[3px]">'
      for (const cell of row) {
        html += 'gap' in cell
          ? `<div style="width:${wide ? cell.gap * 44 - 3 : span(cell.gap)}px"></div>`
          : key(cell.code, wide ? 41 : span(cell.w))
      }
      html += '</div>'
    }
    return `${html}</div>`
  }

  const numpad = NUMPAD.map(({ code, x, y, w, h }) =>
    `<div class="absolute" style="left:${x * U}px;top:${y * U}px">${key(code, span(w), span(h))}</div>`).join('')
  const pad = `<div class="relative self-end" style="width:${padWidth}px;height:${padHeight}px"><span class="numpad-title">Numpad</span>${numpad}</div>`
  const keyboard = `${block(MAIN_ROWS)}<div class="basic-auxiliary">${block(NAV_CLUSTER, true)}${pad}</div>`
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

  function mountKeys(node: HTMLDivElement) {
    node.innerHTML = keyboard
  }

  // Scale the painted keys during a resize, then rasterize the labels at their final zoom.
  function fit(node: HTMLElement) {
    const viewport = node.closest('.desktop-backplate')
    let previous = 0
    let timer: ReturnType<typeof setTimeout>
    const observer = new ResizeObserver((entries) => {
      const width = node.clientWidth
      const viewportResized = entries.some(entry => entry.target === viewport)
      if (!width || (width === previous && !viewportResized)) return
      available = width
      if (previous && !stacked.current && (viewportResized || width < fullWidth)) {
        resizing = true
        clearTimeout(timer)
        timer = setTimeout(() => (resizing = false), 64)
      }
      previous = width
    })
    observer.observe(node)
    if (viewport) observer.observe(viewport)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }

  function keyButton(target: EventTarget | null): HTMLButtonElement | null {
    return target instanceof Element ? target.closest<HTMLButtonElement>('.candidate-key') : null
  }

  function aim(event: PointerEvent) {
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
    if (!btn || !code) return
    drag.start(dragAction ? dragAction(code) : hidEntry(code).action)
    btn.addEventListener('dragend', () => drag.end(), { once: true })
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class='basic-keyboard'
  data-scaling={scaling || undefined}
  data-resizing={resizing || undefined}
  onpointerover={aim}
  onpointermove={aim}
  onpointerdown={aim}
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
      {@attach node => markCurrent(node, 'code', current)}
    ></div>
  </div>
</div>
