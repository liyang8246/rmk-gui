<script lang='ts'>
  import type { Variant } from '../rynk'
  import { variantBounds } from '../lib/layout'

  interface Props {
    variant: Variant
    class?: string
  }

  const { variant, class: klass = '' }: Props = $props()
  const bounds = $derived(variantBounds(variant))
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
              x={rect.x - rect.w / 2 + 0.07}
              y={rect.y - rect.h / 2 + 0.07}
              width={Math.max(0, rect.w - 0.14)}
              height={Math.max(0, rect.h - 0.14)}
              rx={0.12}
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
