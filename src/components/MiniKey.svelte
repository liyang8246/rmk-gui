<script lang='ts'>
  import type { Tint } from '../lib/legend'
  import type { KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { drag } from '../lib/drag.svelte'
  import { aimKey, keySurface } from '../lib/key-reflection'
  import { capLegend } from '../lib/legend'
  import { span } from '../lib/picker-layout'

  import { theme } from '../lib/theme.svelte'

  interface Props {
    label: string
    /// Small second line where the label alone would be ambiguous: `num`, `web`.
    sub?: string
    /// Size in key units; height defaults to one.
    w?: number
    h?: number
    width?: number
    height?: number
    current?: boolean
    draggable?: boolean
    tint?: Tint
    title?: string
    /// Set to make the key a drag source for the board.
    action?: KeyAction
    /// Search text, already lowercased; the label run it matches is picked out.
    highlight?: string
    onpick: () => void
  }

  const {
    label,
    sub,
    w = 1,
    h = 1,
    width = span(w),
    height = span(h),
    current = false,
    draggable = true,
    tint = 'base',
    title,
    action,
    highlight,
    onpick,
  }: Props = $props()

  const icon = $derived(label === 'Shift' ? 'rmk:key-shift' : action ? capLegend(action).icon : undefined)

  const hit = $derived.by(() => {
    if (!highlight) return null
    const at = label.toLowerCase().indexOf(highlight)
    if (at < 0) return null
    const end = at + highlight.length
    return { head: label.slice(0, at), mid: label.slice(at, end), tail: label.slice(end) }
  })

  const side = $derived(sub === 'L' || sub === 'R' ? sub : undefined)
  const state = $derived(current ? 'match' : 'rest')
  const iconSize = $derived(icon === 'rmk:key-space' ? 22 : icon?.startsWith('rmk:arrow') ? 14 : 16)
</script>

<button
  class={['key-surface candidate-key', tint === 'trns' && `
    text-muted-foreground
  `]}
  style:width='{width}px'
  style:height='{height}px'
  style:--key-image={keySurface(width, height, false, 0, state, theme.accent)}
  type='button'
  aria-label={title ?? label}
  onpointerenter={aimKey}
  onpointermove={aimKey}
  onpointerdown={aimKey}
  data-candidate
  data-sign={icon?.startsWith('rmk:key-') || undefined}
  data-contour='candidate'
  data-width={width}
  data-height={height}
  data-side={side}
  data-state={state}
  data-legend={label}
  draggable={draggable && action !== undefined}
  onclick={onpick}
  ondragstart={() => { if (draggable && action !== undefined) drag.start(action) }}
  ondragend={() => drag.end()}
>
  <span class='key-glass' aria-hidden='true'></span>
  <span class='key-engraving'>
    {#if icon}
      <Icon {icon} width={iconSize} height={iconSize} />
    {:else}
      <span class={['key-letter', label.length > 1 && 'key-word']}>
        {#if hit}{hit.head}<span class='text-brand-darker'>{hit.mid}</span>{hit.tail}{:else}{label}{/if}
      </span>
    {/if}
    {#if sub && !side}<span class='key-detail'>{sub}</span>{/if}
  </span>
  {#if side}<span class='key-side' aria-hidden='true'>{side}</span>{/if}
</button>
