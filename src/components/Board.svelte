<script lang='ts'>
  import type { DeviceCapabilities, KeyAction, Variant } from '../rynk'
  import { onDestroy, untrack } from 'svelte'
  import { keyGlyph } from '../lib/icons'
  import { aimKeyNode } from '../lib/key-reflection'
  import { keyActionText } from '../lib/keycode'
  import { variantBounds } from '../lib/layout'
  import { capLegend } from '../lib/legend'
  import { tapHoldProfileId } from '../lib/morse-profiles'

  interface Props {
    variant: Variant
    /// Only for naming `User` keys, whose meaning shifts with `num_ble_profiles`.
    caps?: DeviceCapabilities
    /// The active layer's actions, indexed `[row][col]`.
    layer: KeyAction[][]
    selected: { row: number, col: number } | null
    onselect: (row: number, col: number) => void
    onpress?: (pointerId: number, cell: string) => void
    onassign: (row: number, col: number) => void
    /// When set, encoders become clickable and open their editor.
    onencoder?: (id: number) => void
    /// Matrix cells to draw as physically held (the tester's live bitmap).
    pressed?: ReadonlySet<string>
    /// Cells to dot-mark — the tester's "seen pressed at least once".
    marked?: ReadonlySet<string>
  }

  const { variant, caps, layer, selected, onselect, onpress, onassign, onencoder, pressed, marked }: Props = $props()

  let layoutSize = $state.raw({ w: 0, h: 0 })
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
  const actions = $derived(variant.keys.map<KeyAction>(key => layer[key.row]?.[key.col] ?? 'Transparent'))

  function computeUnit(w: number, h: number): number {
    if (!w || !h || !bounds.w || !fitHeight) return 0
    const ceiling = pitch * Math.min(1.45, Math.max(1.24, 1.26 + (w - 1160) / 2000))
    return Math.min(ceiling, (w * 0.88 + gap) / bounds.w, (h * 0.87 + gap) / fitHeight)
  }

  const baseUnit = $derived(computeUnit(layoutSize.w, layoutSize.h))

  function observeBoard(node: HTMLDivElement) {
    const applySize = (w: number, h: number) => {
      if (w !== layoutSize.w || h !== layoutSize.h) layoutSize = { w, h }
    }

    // Measure synchronously so physical keys paint on the very first frame.
    untrack(() => applySize(node.clientWidth, node.clientHeight))

    const observer = new ResizeObserver(() => applySize(node.clientWidth, node.clientHeight))
    observer.observe(node)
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

  function keyMeta(action: KeyAction) {
    const profileId = tapHoldProfileId(action)
    const legend = capLegend(action, caps)
    const transparent = action === 'Transparent' || action === 'No'
    const macro = legend.tag ? null : /^Macro (\d+)$/.exec(legend.main)
    const main = macro ? 'Macro' : legend.main
    const detail = macro?.[1] ?? legend.tag
    const iconSize = legend.tag?.startsWith('Hold ') ? 16 : legend.main === 'Space' ? 22 : legend.icon?.startsWith('rmk:arrow') ? 17 : 21
    const glyph = legend.icon ? keyGlyph(legend.icon) : undefined
    const legendHeight = profileId !== undefined ? 54 : legend.tag ? 40 : 29
    return { profileId, legend, transparent, main, detail, iconSize, glyph, legendHeight }
  }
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
  {@attach observeBoard}
>
  {#if baseUnit > 0}
    <div
      class='relative shrink-0'
      style:width='{bounds.w * baseUnit}px'
      style:height='{height * baseUnit}px'
      style:--unit={baseUnit}
      style:--key-gap={Math.min(gap, baseUnit / 4)}
    >
      {#each actions as action, idx (positions[idx])}
        {@const key = variant.keys[idx]!}
        {@const position = positions[idx]!}
        {@const meta = keyMeta(action)}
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
          style:--key-w={key.rect.w !== 1 ? key.rect.w : undefined}
          style:--key-h={key.rect.h !== 1 ? key.rect.h : undefined}
          style:--key-rotation='{key.r}deg'
          style:--legend-height={meta.legendHeight !== 29 ? meta.legendHeight : undefined}
          style:z-index={isSelected ? 3 : key.r ? 2 : 1}
          data-ki={idx}
          data-sign={meta.legend.icon?.startsWith('rmk:key-') || undefined}
          data-rotation={key.r || undefined}
          data-legend={meta.legend.main}
          data-profile={meta.profileId}
          data-side={meta.legend.side}
          data-role={meta.detail?.startsWith('Hold ') ? 'hold' : meta.detail?.startsWith('+ ') ? 'chord' : undefined}
          data-state={state}
          type='button'
          aria-label={meta.profileId === undefined ? keyActionText(action) : `${keyActionText(action)}, Profile ${meta.profileId}`}
          data-drop={isDragOver || undefined}
          data-live={isPressed || undefined}
          aria-pressed={isSelected}
        >
          <span class='key-engraving'>
            {#if meta.glyph}
              <svg aria-hidden='true' role='img' width={meta.iconSize} height={meta.iconSize} viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round'>
                <path d={meta.glyph.path} transform={meta.glyph.transform} stroke-width={meta.glyph.strokeWidth} />
              </svg>
            {:else}
              <span class={['key-letter', meta.main.length > 1 && 'key-word', (meta.main.length > 6 || meta.legend.main === 'Caps Word') && `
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
        </button>
        {#if key.rect2}
          <button
            class={['key-surface physical-key', meta.transparent && !isSelected && `
              text-muted-foreground
            `]}
            style:--key-x={key.rect.x - originX}
            style:--key-y={key.rect.y - originY}
            style:--key-w={key.rect2.w !== 1 ? key.rect2.w : undefined}
            style:--key-h={key.rect2.h !== 1 ? key.rect2.h : undefined}
            style:--offset-x={key.rect2.x - key.rect.x}
            style:--offset-y={key.rect2.y - key.rect.y}
            style:--key-rotation='{key.r}deg'
            style:--legend-height={meta.legendHeight !== 29 ? meta.legendHeight : undefined}
            style:z-index={isSelected ? 3 : key.r ? 2 : 1}
            data-ki={idx}
            data-sign={meta.legend.icon?.startsWith('rmk:key-') || undefined}
            data-rotation={key.r || undefined}
            data-legend={meta.legend.main}
            data-profile={meta.profileId}
            data-side={meta.legend.side}
            data-role={meta.detail?.startsWith('Hold ') ? 'hold' : meta.detail?.startsWith('+ ') ? 'chord' : undefined}
            data-state={state}
            type='button'
            aria-label={meta.profileId === undefined ? keyActionText(action) : `${keyActionText(action)}, Profile ${meta.profileId}`}
            data-drop={isDragOver || undefined}
            data-live={isPressed || undefined}
            tabindex={-1}
            aria-pressed={isSelected}
          ></button>
        {/if}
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
          style:left='{(encoder.x - originX - 0.5) * baseUnit + 4}px'
          style:top='{(encoder.y - originY - 0.5) * baseUnit + 4}px'
          style:width='{baseUnit - 8}px'
          style:height='{baseUnit - 8}px'
          type='button'
          disabled={!onencoder}
          aria-label={onencoder ? `Edit encoder ${encoder.id}` : `Encoder ${encoder.id}`}
          onclick={() => onencoder?.(encoder.id)}
        >
          E{encoder.id}
        </button>
      {/each}
    </div>
  {/if}
</div>
