<script lang='ts'>
  import type { LabelSize, Tint } from '../lib/legend'
  import type { KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { drag } from '../lib/drag.svelte'
  import { keyContour } from '../lib/key-contour'
  import { aimKey } from '../lib/key-reflection'
  import { capLegend, labelSize } from '../lib/legend'
  import { span } from '../lib/picker-layout'

  interface Props {
    label: string
    /// Small second line where the label alone would be ambiguous: `num`, `web`.
    sub?: string
    /// Size in key units; height defaults to one.
    w?: number
    h?: number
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
    tint = 'base',
    title,
    action,
    highlight,
    onpick,
  }: Props = $props()

  const icon = $derived(action ? capLegend(action).icon : undefined)

  const hit = $derived.by(() => {
    if (!highlight) return null
    const at = label.toLowerCase().indexOf(highlight)
    if (at < 0) return null
    const end = at + highlight.length
    return { head: label.slice(0, at), mid: label.slice(at, end), tail: label.slice(end) }
  })

  const SIZES: Record<LabelSize, string> = {
    lg: 'text-[13px]',
    md: 'text-[11px]',
    sm: 'text-[9px]',
  }
</script>

<button
  class={[`
    key-surface inline-flex shrink-0 flex-col items-center justify-center gap-px
    px-0.5 font-medium
  `, tint === 'trns' && 'text-muted-foreground']}
  style:width='{span(w)}px'
  style:height='{span(h)}px'
  type='button'
  aria-label={title ?? label}
  onpointermove={aimKey}
  data-candidate
  data-contour='candidate'
  style:--key-shape={keyContour(span(w), span(h))}
  draggable={action !== undefined}
  onclick={onpick}
  ondragstart={() => { if (action !== undefined) drag.start(action) }}
  ondragend={() => drag.end()}
>
  {#if icon}
    <Icon {icon} width={15} height={15} class='pointer-events-none' />
  {:else}
    <span class={['text-center leading-[1.1] text-balance', SIZES[labelSize(label)]]}>
      {#if hit}{hit.head}<span class='
        text-brand-darker
        dark:text-brand-fill
      '>{hit.mid}</span>{hit.tail}{:else}{label}{/if}
    </span>
  {/if}
  {#if sub}
    <span class='text-[7px] leading-none opacity-55'>{sub}</span>
  {/if}
</button>
