<script lang='ts'>
  import { tick } from 'svelte'
  import { prefersReducedMotion } from 'svelte/motion'
  import Button from './Button.svelte'
  import Icon from './Icon.svelte'

  interface Props {
    label: string
    firstFree: number
    draft: number | null
    disabled?: boolean
    title?: string
  }

  let { label, firstFree, draft = $bindable(), disabled, title }: Props = $props()

  async function add() {
    if (firstFree < 0) return
    draft = firstFree
    await tick()
    const row = document.querySelector('.desktop-content [data-draft]:not(:has(.macro-text))')
    row?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion.current ? 'instant' : 'smooth' })
    row?.querySelector<HTMLElement>('.combo-terms button, .rule-key, .rule-add button')?.focus({ preventScroll: true })
  }
</script>

<Button
  variant='brand'
  disabled={disabled || firstFree < 0}
  title={title ?? (firstFree < 0 ? 'Every slot is in use' : undefined)}
  onclick={add}
>
  <Icon icon='rmk:plus' width={15} height={15} />
  {label}
</Button>
