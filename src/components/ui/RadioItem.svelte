<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { RadioContext } from './RadioGroup.svelte'
  import { getContext } from 'svelte'
  import { RADIO_CTX } from './RadioGroup.svelte'

  interface Props {
    'value': string
    'class'?: string | (string | false | null | undefined)[]
    'aria-label'?: string
    'disabled'?: boolean
    'children': Snippet
  }

  const { value, class: klass, 'aria-label': ariaLabel, disabled = false, children }: Props = $props()
  const ctx = getContext<RadioContext>(RADIO_CTX)

  const checked = $derived(ctx.value === value)
  const isDisabled = $derived(ctx.disabled || disabled)
  const isFirst = $derived(ctx.registerFirst(value))
  const tabbable = $derived(checked || (!ctx.hasMatch && isFirst))
</script>

<button
  type='button'
  role='radio'
  aria-checked={checked}
  aria-label={ariaLabel}
  data-radio-value={value}
  data-state={checked ? 'checked' : 'unchecked'}
  tabindex={tabbable ? 0 : -1}
  disabled={isDisabled}
  class={klass}
  onclick={() => ctx.select(value)}
>
  {@render children()}
</button>
