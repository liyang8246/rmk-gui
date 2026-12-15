<script lang='ts'>
  import type { Variant } from '../rynk'
  import { variantBounds } from '../lib/layout'

  interface Props {
    variant: Variant
    class?: string
  }

  const { variant, class: klass = '' }: Props = $props()
  const bounds = $derived(variantBounds(variant))
  const gap = $derived(0.27 * Math.min(1, ...variant.keys.map(k => Math.min(k.rect.w, k.rect.h))))
</script>

{#if bounds.w && bounds.h}
  <svg
    class={klass}
    viewBox='{bounds.x - bounds.w / 2} {bounds.y - bounds.h / 2} {bounds.w} {bounds.h}'
    fill='currentColor'
    aria-hidden='true'
  >
    {#each variant.keys as key (key.row * 256 + key.col)}
      <g transform='rotate({key.r} {key.rect.x} {key.rect.y})'>
        {#each [key.rect, key.rect2] as rect, i (i)}
          {#if rect}
            <rect
              x={rect.x - rect.w / 2 + gap / 2}
              y={rect.y - rect.h / 2 + gap / 2}
              width={Math.max(0, rect.w - gap)}
              height={Math.max(0, rect.h - gap)}
              rx={0.19 * Math.min(rect.w - gap, rect.h - gap)}
            />
          {/if}
        {/each}
      </g>
    {/each}
    {#each variant.encoders as encoder (encoder.id)}
      <circle cx={encoder.x} cy={encoder.y} r={0.43} />
    {/each}
  </svg>
{/if}
