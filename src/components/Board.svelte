<script module lang='ts'>
  import type { DeviceCapabilities, KeyAction, Variant } from '../rynk'
  import { keyGlyph } from '../lib/icons'
  import { keyActionText } from '../lib/keycode'
  import { capLegend } from '../lib/legend'
  import { tapHoldProfileId } from '../lib/morse-profiles'
  import { stickyProfileId } from '../lib/sticky'

  type KeyMeta = ReturnType<typeof buildKeyMeta>
  const strings: Record<string, KeyMeta> = Object.create(null)
  const cache = new WeakMap<object, { profiles?: number, meta: KeyMeta }>()

  function buildKeyMeta(action: KeyAction, caps?: DeviceCapabilities) {
    const profileId = tapHoldProfileId(action) ?? stickyProfileId(action)
    const legend = capLegend(action, caps)
    const transparent = action === 'Transparent' || action === 'No'
    const macro = legend.tag ? null : /^Macro (\d+)$/.exec(legend.main)
    const main = macro ? 'Macro' : legend.main
    const detail = macro?.[1] ?? legend.tag
    const iconSize = legend.tag?.startsWith('Hold ') ? 16 : legend.main === 'Space' ? 22 : legend.icon?.startsWith('rmk:arrow') ? 17 : 21
    const glyph = legend.icon ? keyGlyph(legend.icon) : undefined
    const legendHeight = profileId !== undefined ? 54 : legend.tag ? 40 : 29
    const text = keyActionText(action)
    return {
      profileId,
      legend,
      transparent,
      main,
      detail,
      iconSize,
      glyph,
      legendHeight,
      ariaLabel: profileId === undefined ? text : `${text}, Profile ${profileId}`,
      sign: legend.icon?.startsWith('rmk:key-') ? true : undefined,
      role: detail?.startsWith('Hold ') ? 'hold' : detail?.startsWith('+ ') ? 'chord' : undefined,
      isWord: main.length > 1,
      isLong: main.length > 6 || legend.main === 'Caps Word',
    }
  }

  function getKeyMeta(action: KeyAction, caps?: DeviceCapabilities) {
    if (typeof action === 'string') return strings[action] ??= buildKeyMeta(action, caps)
    const profiles = caps?.num_ble_profiles
    const cached = cache.get(action)
    if (cached && cached.profiles === profiles) return cached.meta
    const meta = buildKeyMeta(action, caps)
    cache.set(action, { profiles, meta })
    return meta
  }
</script>

<script lang='ts'>
  import { onDestroy } from 'svelte'
  import { aimKeyNode } from '../lib/key-reflection'
  import { variantBounds } from '../lib/layout'

  interface Props {
    variant: Variant
    caps?: DeviceCapabilities
    layer: KeyAction[][]
    selected: { row: number, col: number } | null
    onselect: (row: number, col: number) => void
    onpress?: (pointerId: number, cell: string) => void
    onassign: (row: number, col: number) => void
    onencoder?: (id: number) => void
    pressed?: ReadonlySet<string>
    marked?: ReadonlySet<string>
  }

  const { variant, caps, layer, selected, onselect, onpress, onassign, onencoder, pressed, marked }: Props = $props()

  let ready = $state(false)
  let dragOver = $state<string | null>(null)

  // In Apple WebKit, promoting the board allocates a second large backing store on hover.
  const promoteBoard = !CSS.supports('font', '-apple-system-body')

  // Reuse the compositor layer across quick boundary crossings, without delaying a single exit.
  const layerGraceMs = 350
  let lastExit = -Infinity
  let releaseLayer: number | undefined
  let overKeys = $state(false)
  let retainLayer = $state(false)

  const bounds = $derived(variantBounds(variant))
  const pitch = 60
  const gap = 4.5
  // Let tilted corners use the gutter while keeping the lower shadow clear.
  const tilted = $derived(bounds.h >= 1 && variant.keys.some(key => key.r % 90 !== 0))
  const fitHeight = $derived(tilted ? Math.round(bounds.h * pitch - gap) / pitch : bounds.h)
  const height = $derived(tilted ? fitHeight - 6 / pitch : fitHeight)
  const originX = $derived(bounds.x - bounds.w / 2)
  const originY = $derived(bounds.y - height / 2 + (tilted ? 0.45 / pitch : 0))
  const positions = $derived(variant.keys.map(({ row, col }) => `${row},${col}`))
  const metas = $derived(variant.keys.map(({ row, col }) => getKeyMeta(layer[row]?.[col] ?? 'Transparent', caps)))
  // Both halves of a stepped key share the same rotation centre and matrix cell.
  const faces = $derived(variant.keys.flatMap((key, idx) => {
    const front = { idx, rect: key.rect, id: positions[idx]! }
    return key.rect2 ? [{ idx, rect: key.rect2, id: `${front.id}:back` }, front] : [front]
  }))

  function observeBoard(board: HTMLDivElement) {
    const area = board.parentElement!
    let lastUnit = -1

    function measure() {
      const w = area.clientWidth
      const h = area.clientHeight
      const ceiling = pitch * Math.min(1.45, Math.max(1.24, 1.26 + (w - 1160) / 2000))
      const unit = w && h && bounds.w && fitHeight
        ? Math.min(ceiling, (w * 0.88 + gap) / bounds.w, (h * 0.87 + gap) / fitHeight)
        : 0
      if (unit === lastUnit) return
      lastUnit = unit
      ready = unit > 0
      // Only the shared coordinate system changes during a resize.
      board.style.cssText = `width:${bounds.w * unit}px;height:${height * unit}px;--unit:${unit};--key-gap:${Math.min(gap, unit / 4)}`
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    return () => observer.disconnect()
  }

  function keyFrom(target: EventTarget | null): HTMLButtonElement | null {
    return target instanceof Element ? target.closest<HTMLButtonElement>('.physical-key') : null
  }

  function onpointerover(event: PointerEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    if (promoteBoard && !overKeys && event.pointerType !== 'touch') overKeys = true
    if (event.relatedTarget instanceof Node && key.contains(event.relatedTarget)) return
    aimKeyNode(key, event)
  }

  function onpointermove(event: PointerEvent) {
    const key = keyFrom(event.target)
    if (key) aimKeyNode(key, event)
  }

  function onpointerdown(event: PointerEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    aimKeyNode(key, event)
    if (event.button === 0 && onpress) {
      const idx = Number(key.dataset.ki)
      const pos = positions[idx]
      if (pos) onpress(event.pointerId, pos)
    }
  }

  function onclick(event: MouseEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    const item = variant.keys[Number(key.dataset.ki)]
    if (item) onselect(item.row, item.col)
  }

  function ondragover(event: DragEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    event.preventDefault()
    const pos = positions[Number(key.dataset.ki)] ?? null
    if (dragOver !== pos) dragOver = pos
  }

  function ondragleave(event: DragEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    if (event.relatedTarget instanceof Node && key.contains(event.relatedTarget)) return
    if (dragOver === positions[Number(key.dataset.ki)]) dragOver = null
  }

  function ondrop(event: DragEvent) {
    const key = keyFrom(event.target)
    if (!key) return
    event.preventDefault()
    dragOver = null
    const item = variant.keys[Number(key.dataset.ki)]
    if (item) onassign(item.row, item.col)
  }

  function leaveBoard(event: PointerEvent) {
    if (!overKeys || event.pointerType === 'touch') return
    overKeys = false
    if (event.timeStamp - lastExit < 2 * layerGraceMs) {
      retainLayer = true
      clearTimeout(releaseLayer)
      releaseLayer = window.setTimeout(() => {
        retainLayer = false
      }, layerGraceMs)
    }
    lastExit = event.timeStamp
  }

  onDestroy(() => clearTimeout(releaseLayer))
</script>

<div
  class='board-space'
  role='presentation'
  data-over-keys={overKeys || undefined}
  data-retain-layer={retainLayer || undefined}
  {onpointerover}
  {onpointermove}
  {onpointerdown}
  onpointerleave={leaveBoard}
  {onclick}
  {ondragover}
  {ondragleave}
  {ondrop}
>
  <div class='relative shrink-0' {@attach observeBoard}>
    {#if ready}
      {#each faces as { idx, rect, id } (id)}
        {@const meta = metas[idx]!}
        {@const key = variant.keys[idx]!}
        {@const secondary = rect !== key.rect}
        {@const position = positions[idx]!}
        {@const isSelected = selected?.row === key.row && selected?.col === key.col}
        {@const isPressed = pressed?.has(position) ?? false}
        {@const isDragOver = dragOver === position}
        {@const isTested = marked?.has(position) ?? false}
        {@const state = isDragOver ? 'drag' : isSelected || isPressed ? 'target' : 'rest'}
        <button
          class={['key-surface physical-key', meta.transparent && !isSelected && `
            text-muted-foreground
          `]}
          style:--key-x={key.rect.x - originX}
          style:--key-y={key.rect.y - originY}
          style:--key-w={rect.w !== 1 ? rect.w : undefined}
          style:--key-h={rect.h !== 1 ? rect.h : undefined}
          style:--offset-x={secondary ? rect.x - key.rect.x : undefined}
          style:--offset-y={secondary ? rect.y - key.rect.y : undefined}
          style:--key-rotation={key.r ? `${key.r}deg` : undefined}
          style:--legend-height={meta.legendHeight !== 29 ? meta.legendHeight : undefined}
          style:z-index={isSelected ? 3 : key.r ? 2 : undefined}
          data-ki={idx}
          data-sign={meta.sign}
          data-rotation={key.r || undefined}
          data-legend={meta.legend.main}
          data-profile={meta.profileId}
          data-side={meta.legend.side}
          data-role={meta.role}
          data-state={state}
          type='button'
          aria-label={meta.ariaLabel}
          data-drop={isDragOver || undefined}
          data-live={isPressed || undefined}
          aria-pressed={isSelected || isPressed} tabindex={secondary ? -1 : undefined}
        >
          {#if !secondary}
            <span class='key-engraving'>
              {#if meta.glyph}
                <svg aria-hidden='true' role='img' width={meta.iconSize} height={meta.iconSize} viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round'>
                  <path d={meta.glyph.path} transform={meta.glyph.transform} stroke-width={meta.glyph.strokeWidth} />
                </svg>
              {:else}
                <span class={['key-letter', meta.isWord && 'key-word', meta.isLong && `
                  key-long
                `]}>{meta.main}</span>
              {/if}
              {#if meta.detail}
                <span class='key-detail'>
                  {#if meta.detail.startsWith('Hold ')}<small>Hold</small> {meta.detail.slice(5)}{:else}{meta.detail}{/if}
                </span>
              {/if}
              {#if isTested && !isSelected && !isPressed}
                <span class='tested-dot' aria-hidden='true'></span>
              {/if}
            </span>
            {#if meta.legend.side}<span class='key-side' aria-hidden='true'>{meta.legend.side}</span>{/if}
            {#if meta.profileId !== undefined}
              <span class='key-profile' aria-hidden='true'>Profile {meta.profileId}</span>
            {/if}
          {/if}
        </button>
      {/each}

      {#each variant.encoders as encoder (encoder.id)}
        <button
          class={[
            `
              absolute flex items-center justify-center rounded-full border
              border-dashed border-kc-border bg-kc-mod-top text-[10px]
              font-semibold text-muted-foreground
            `,
            onencoder && `
              cursor-pointer
              hover:border-brand hover:text-brand-darker
            `,
          ]}
          style:left='calc({encoder.x - originX - 0.5} * var(--unit) * 1px + 4px)'
          style:top='calc({encoder.y - originY - 0.5} * var(--unit) * 1px + 4px)'
          style:width='calc(var(--unit) * 1px - 8px)'
          style:height='calc(var(--unit) * 1px - 8px)'
          type='button'
          disabled={!onencoder}
          aria-label={onencoder ? `Edit encoder ${encoder.id}` : `Encoder ${encoder.id}`}
          onclick={() => onencoder?.(encoder.id)}
        >
          E{encoder.id}
        </button>
      {/each}
    {/if}
  </div>
</div>
