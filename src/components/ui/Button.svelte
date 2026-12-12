<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { Button as BitsButton } from 'bits-ui'

  interface Props {
    variant?: 'brand' | 'outline'
    size?: 'sm' | 'default'
    disabled?: boolean
    title?: string
    class?: string
    onclick?: () => void
    children: Snippet
  }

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

<BitsButton.Root
  class={['desktop-hover desktop-action', variant === 'brand' && `
    desktop-primary
  `, size === 'sm'
      ? `h-7`
      : `h-[30px]`, klass]}
  {title}
  {disabled}
  {onclick}
>
  {@render children()}
</BitsButton.Root>
