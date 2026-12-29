<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { aimControl } from '../../lib/key-reflection'

  interface Props {
    variant?: 'brand' | 'outline'
    size?: 'sm' | 'default'
    disabled?: boolean
    title?: string
    onclick?: () => void
    children: Snippet
  }

  const description = $props.id()
  const { variant, size, disabled, title, onclick, children }: Props = $props()
</script>

<button
  type='button'
  class={['desktop-hover desktop-action', size === 'sm' ? 'h-7' : 'h-[30px]']}
  class:desktop-primary={variant === 'brand'}
  onpointerenter={variant === 'brand' ? aimControl : undefined}
  onpointermove={variant === 'brand' ? aimControl : undefined}
  onpointerdown={variant === 'brand' ? aimControl : undefined}
  aria-describedby={title ? description : undefined}
  {disabled}
  {onclick}
>
  {@render children()}
</button>
{#if title}<span id={description} hidden>{title}</span>{/if}
