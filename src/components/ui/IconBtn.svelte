<script lang='ts'>
  import Icon from './Icon.svelte'

  interface Props {
    icon: string
    title: string
    size?: number
    disabled?: boolean
    class?: string
    onclick?: () => void
  }

  const { icon, title, size = 28, disabled, class: klass, onclick }: Props = $props()
  const glyph = $derived(size === 29 ? 17 : Math.round(size * 0.53))
</script>

<button
  type='button'
  class={['desktop-hover desktop-action desktop-icon', klass]}
  style='width: {size}px; height: {size}px'
  aria-label={title}
  {disabled}
  {onclick}
>
  <Icon {icon} width={glyph} height={glyph} />
</button>
