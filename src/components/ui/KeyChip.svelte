<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { aimKey } from '../../lib/key-reflection'

  interface Props {
    /// Legend drawn on the chip; pass '—' for a key not yet picked.
    label: string
    /// Brand outline for the chip holding the item's result (its output).
    emphasis?: boolean
    title?: string
    disabled?: boolean
    onclick: () => void
    /// When set, a small × appears on hover to remove the chip in place.
    onremove?: () => void
    removeTitle?: string
  }

  const {
    label,
    emphasis = false,
    title,
    disabled = false,
    onclick,
    onremove,
    removeTitle = 'Remove',
  }: Props = $props()
</script>

<!-- The one shape for "a key you can click to change", so a keycap chip reads
     the same on every advanced page. -->
<span class='group relative inline-flex'>
  <button
    class={[`
      key-surface inline-flex h-10 items-center justify-center px-2 text-[13px]
      font-medium
    `, emphasis ? 'min-w-[88px]' : 'min-w-[46px]']}
    type='button'
    aria-label={title ?? label}
    onpointermove={aimKey}
    {disabled}
    {onclick}
  >
    {label}
  </button>
  {#if onremove && !disabled}
    <button
      class={`
        absolute -top-1.5 -right-1.5 z-10 inline-flex size-4 cursor-pointer
        items-center justify-center rounded-full bg-foreground text-background
        opacity-0 transition-opacity
        group-hover:opacity-100
        focus-visible:opacity-100
      `}
      type='button'
      aria-label={removeTitle}
      onclick={onremove}
    >
      <Icon icon='lucide:x' width={10} height={10} />
    </button>
  {/if}
</span>
