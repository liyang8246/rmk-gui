<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { aimKey } from '../../lib/key-reflection'

  interface Props {
    /// Legend drawn on the chip; pass '—' for a key not yet picked.
    label: string
    /// Brand outline for the chip holding the item's result (its output).
    emphasis?: boolean
    title?: string
    description?: string
    side?: string
    selected?: boolean
    minimum?: number
    detail?: string
    disabled?: boolean
    readonly?: boolean
    onclick?: () => void
    /// When set, a small × appears on hover to remove the chip in place.
    onremove?: () => void
    removeTitle?: string
  }

  const {
    label,
    emphasis = false,
    title,
    description,
    side,
    selected = false,
    minimum = 0,
    detail,
    disabled = false,
    readonly = false,
    onclick,
    onremove,
    removeTitle = 'Remove',
  }: Props = $props()
  const descriptionId = $props.id()
  const text = $derived(label === 'Bksp' ? 'Backspace' : label === 'Gui' ? 'GUI' : label)
  const labelWidth = $derived(side ? (emphasis ? 96 : 46) : text.length * 8 + (emphasis ? 34 : 22))
  const width = $derived(Math.min(136, Math.max(minimum, emphasis ? 88 : 46, labelWidth, (detail?.length ?? 0) * 6 + 14)))
  const state = $derived(selected ? 'target' : 'rest')
</script>

<span class='group relative inline-flex'>
  <button
    tabindex={readonly ? -1 : undefined}
    aria-disabled={readonly || undefined}
    class={['key-surface rule-key', emphasis && 'rule-output']}
    style:width='{width}px'
    data-legend={text}
    data-side={side}
    data-state={state}
    type='button'
    aria-label={title ?? description ?? text}
    aria-describedby={title && description ? descriptionId : undefined}
    onpointerenter={aimKey}
    onpointermove={aimKey}
    onpointerdown={aimKey}
    {disabled}
    {onclick}
  >
    <span class='key-engraving'>
      <span class='key-letter'>{text}</span>
      {#if detail}<span class='key-detail'>{detail}</span>{/if}
    </span>
    {#if side}<span class='key-side' aria-hidden='true'>{side}</span>{/if}
  </button>
  {#if title && description}<span id={descriptionId} class='sr-only'>{description}</span>{/if}
  {#if onremove && !disabled}
    <button
      class={`
        absolute -top-2.5 -right-2.5 z-10 inline-flex size-6 cursor-pointer
        items-center justify-center rounded-full opacity-0 transition-opacity
        group-hover:opacity-100
        focus-visible:opacity-100
      `}
      type='button'
      aria-label={removeTitle}
      onclick={onremove}
    >
      <span class='
        inline-flex size-4 items-center justify-center rounded-full
        bg-foreground text-background
      '>
        <Icon icon='lucide:x' width={10} height={10} />
      </span>
    </button>
  {/if}
</span>
