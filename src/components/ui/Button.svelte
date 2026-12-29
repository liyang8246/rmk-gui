<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { aimControl } from '../../lib/key-reflection'

  interface Props {
    variant?: 'brand' | 'outline'
    size?: 'sm' | 'default'
    disabled?: boolean
    title?: string
    class?: string
    onclick?: () => void
    children: Snippet
  }

  const description = $props.id()
  const {
    variant = 'outline',
    size = 'default',
    disabled = false,
    title,
    class: klass = '',
    onclick,
    children,
  }: Props = $props()
</script>

<button
  type='button'
  class={['desktop-hover desktop-action', variant === 'brand' && `
    desktop-primary
  `, size === 'sm'
      ? `h-7`
      : `h-[30px]`, klass]}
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
