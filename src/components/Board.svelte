<script lang='ts'>
  import type { DeviceCapabilities, KeyAction, Variant } from '../rynk'
  import { variantBounds } from '../lib/layout'
  import Keycap from './Keycap.svelte'

  interface Props {
    variant: Variant
    /// Only for naming `User` keys, whose meaning shifts with `num_ble_profiles`.
    caps?: DeviceCapabilities
    /// The active layer's actions, indexed `[row][col]`.
    layer: KeyAction[][]
    selected: { row: number, col: number } | null
    onselect: (row: number, col: number) => void
    onassign: (row: number, col: number) => void
    /// When set, encoders become clickable and open their editor.
    onencoder?: (id: number) => void
    /// Matrix cells to draw as physically held (the tester's live bitmap).
    pressed?: ReadonlySet<string>
    /// Cells to dot-mark — the tester's "seen pressed at least once".
    marked?: ReadonlySet<string>
  }

  const { variant, caps, layer, selected, onselect, onassign, onencoder, pressed, marked }: Props = $props()

  let boxWidth = $state(0)
  let boxHeight = $state(0)
  let dragOver = $state<string | null>(null)

  const bounds = $derived(variantBounds(variant))
  const pitch = 60
  const gap = 4.5
  // Let tilted corners use the gutter while keeping the lower shadow clear.
  const tilted = $derived(bounds.h >= 1 && variant.keys.some(key => key.r % 90 !== 0))
  const fitHeight = $derived(tilted ? Math.round(bounds.h * pitch - gap) / pitch : bounds.h)
  const height = $derived(tilted ? fitHeight - 6 / pitch : fitHeight)
  const originY = $derived(bounds.y - height / 2 + (tilted ? 0.45 / pitch : 0))
  const unit = $derived.by(() => {
    if (!boxWidth || !boxHeight) return 0
    const ceiling = pitch * Math.min(1.45, Math.max(1.24, 1.26 + (boxWidth - 1160) / 2000))
    return Math.min(ceiling, (boxWidth * 0.88 + gap) / bounds.w, (boxHeight * 0.87 + gap) / fitHeight)
  })
  const originX = $derived(bounds.x - bounds.w / 2)

  const cell = (row: number, col: number) => `${row},${col}`
</script>

<div class='board-space' bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
  {#if unit > 0}
    <div
      class='relative shrink-0'
      style:width='{bounds.w * unit}px'
      style:height='{height * unit}px'
      style:--unit={unit}
      style:--key-gap={Math.min(gap, unit / 4)}
    >
      {#each variant.keys as key (cell(key.row, key.col))}
        {@const action = layer[key.row]?.[key.col] ?? 'Transparent'}
        <Keycap
          {action}
          {caps}
          rect={key.rect}
          rect2={key.rect2}
          rotation={key.r}
          {originX}
          {originY}
          selected={selected?.row === key.row && selected?.col === key.col}
          tested={marked?.has(cell(key.row, key.col)) ?? false}
          dragOver={dragOver === cell(key.row, key.col)}
          pressed={pressed?.has(cell(key.row, key.col)) ?? false}
          onclick={() => onselect(key.row, key.col)}
          ondropaction={() => onassign(key.row, key.col)}
          ondragstate={(over) => { dragOver = over ? cell(key.row, key.col) : null }}
        />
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
          style:left='{(encoder.x - originX - 0.5) * unit + 4}px'
          style:top='{(encoder.y - originY - 0.5) * unit + 4}px'
          style:width='{unit - 8}px'
          style:height='{unit - 8}px'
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
