<script module lang='ts'>
  import { createContext } from 'svelte'

  const [getRadioGroup, setRadioGroup] = createContext<{
    readonly value: string
    readonly disabled: boolean
    select: (value: string) => void
    registerFirst: (value: string) => boolean
  }>()
  export { getRadioGroup }
</script>

<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { navigationIndex } from '../../lib/active-tab'

  interface Props extends HTMLAttributes<HTMLDivElement> {
    value: string
    orientation?: 'horizontal' | 'vertical'
    disabled?: boolean
    children: Snippet
  }

  let { value = $bindable(), orientation = 'horizontal', disabled = false, children, ...attributes }: Props = $props()
  let first: string | undefined

  function select(next: string) {
    if (!disabled) value = next
  }

  function onkeydown(event: KeyboardEvent & { currentTarget: HTMLDivElement }) {
    if (disabled) return
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')]
    const target = items[navigationIndex(event.key, items.indexOf(document.activeElement as HTMLButtonElement), items.length)]
    if (!target) return
    event.preventDefault()
    select(target.dataset.radioValue!)
    target.focus()
  }

  setRadioGroup({
    get value() { return value },
    get disabled() { return disabled },
    select,
    registerFirst(next) { return (first ??= next) === next },
  })
</script>

<div
  {...attributes}
  role='radiogroup' tabindex={-1} aria-orientation={orientation} aria-disabled={disabled || undefined} {onkeydown}
>
  {@render children()}
</div>
