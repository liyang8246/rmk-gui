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
  class={['desktop-hover desktop-action p-0', active && 'text-brand-darker', klass]}
  style='width: {size}px; height: {size}px'
  aria-label={title}
  data-active={active || undefined}
  {disabled}
  {onclick}
>
  <Icon {icon} width={Math.round(size * 0.53)} height={Math.round(size * 0.53)} />
</BitsButton.Root>
