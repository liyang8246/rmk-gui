<script lang='ts'>
  import type { KeyAction } from '../rynk'
  import { drag } from '../lib/drag.svelte'
  import { aimKey } from '../lib/key-reflection'
  import { pickerIcon } from '../lib/legend'
  import KeyGlyph from './KeyGlyph.svelte'

  interface Props {
    label: string
    side?: 'L' | 'R'
    width: number
    height: number
    current?: boolean
    draggable?: boolean
    title?: string
    action: KeyAction
    highlight?: string
    onpick: () => void
  }

  const {
    label,
    side,
    width,
    height,
    current = false,
    draggable = true,
    title,
    action,
    highlight,
    onpick,
  }: Props = $props()

  const hit = $derived(highlight ? label.toLowerCase().indexOf(highlight) : -1)
  const icon = $derived(highlight ? undefined : label === 'Shift' ? 'rmk:key-shift' : pickerIcon(action))
  const iconSize = $derived(icon === 'rmk:key-space' ? 22 : icon?.startsWith('rmk:arrow') ? 14 : 16)
</script>

{#snippet letter()}
  <span class='key-engraving key-letter' class:key-word={label.length > 1}>{label}</span>
{/snippet}

<button
  class='key-surface candidate-key'
  style={width === 33 && height === 33 ? undefined : `width: ${width}px; height: ${height}px; --key-radius: ${Math.min(width, height) * 0.254}px`}
  type='button'
  aria-label={title ?? label}
  aria-current={current || undefined}
  title={icon ? title : undefined}
  onpointerover={aimKey}
  onpointermove={aimKey}
  onpointerdown={aimKey}
  data-candidate
  data-sign={icon?.startsWith('rmk:key-') || undefined}
  data-side={side}
  data-state={current ? 'match' : 'rest'}
  data-legend={label}
  {draggable}
  onclick={onpick}
  ondragstart={(event) => {
    if (!draggable) return
    drag.start(action)
    event.currentTarget.addEventListener('dragend', () => drag.end(), { once: true })
  }}
>
  <!-- Plain keys only need one reactive branch when filtering a large list. -->
  {#if icon || side || hit >= 0}
    {#if icon}
      <span class='key-engraving'><KeyGlyph {icon} size={iconSize} /></span>
    {:else if highlight && hit >= 0}
      <span class='key-engraving key-letter' class:key-word={label.length > 1}>
        <span>{label.slice(0, hit)}<mark>{label.slice(hit, hit + highlight.length)}</mark>{label.slice(hit + highlight.length)}</span>
      </span>
    {:else}
      {@render letter()}
    {/if}
    {#if side}<span class='key-side' aria-hidden='true'>{side}</span>{/if}
  {:else}
    {@render letter()}
  {/if}
</button>
