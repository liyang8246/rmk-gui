<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import { getRadioGroup } from './RadioGroup.svelte'

  interface Props extends HTMLButtonAttributes {
    value: string
    children: Snippet
  }

  const { value, disabled, children, ...attributes }: Props = $props()
  const ctx = getRadioGroup()
  const checked = $derived(ctx.value === value)
  const isDisabled = $derived(ctx.disabled || disabled)
  const isFirst = $derived(ctx.registerFirst(value))
  const tabbable = $derived(checked || (ctx.value === '' && isFirst))
</script>

<button
  type='button'
  role='radio'
  aria-checked={checked}
  data-radio-value={value}
  data-state={checked ? 'checked' : 'unchecked'}
  tabindex={tabbable ? 0 : -1}
  disabled={isDisabled}
  {...attributes}
  onclick={() => ctx.select(value)}
>
  {@render children()}
</button>
