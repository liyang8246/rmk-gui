<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { Button as BitsButton } from 'bits-ui'

  interface Props {
    icon: string
    title: string
    size?: number
    disabled?: boolean
    /// Amber fill for a control that stays on between clicks (auto-advance).
    active?: boolean
    class?: string
    onclick?: () => void
  }

  const {
    icon,
    title,
    size = 28,
    disabled = false,
    active = false,
    class: klass = '',
    onclick,
  }: Props = $props()
</script>

<BitsButton.Root
  class={['desktop-hover desktop-action desktop-icon', active && `
    text-brand-darker
  `, klass]}
  style='width: {size}px; height: {size}px'
  aria-label={title}
  data-active={active || undefined}
  {disabled}
  {onclick}
>
  <Icon {icon} width={size === 29 ? 17 : Math.round(size * 0.53)} height={size === 29 ? 17 : Math.round(size * 0.53)} />
</BitsButton.Root>
