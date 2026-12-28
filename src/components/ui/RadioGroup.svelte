<script module lang='ts'>
  export interface RadioContext {
    readonly value: string
    readonly disabled: boolean
    readonly orientation: 'horizontal' | 'vertical'
    readonly hasMatch: boolean
    select: (next: string) => void
    registerFirst: (val: string) => boolean
  }

  export const RADIO_CTX = Symbol('radio-group')
</script>

<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { setContext } from 'svelte'

  interface Props {
    'value': string
    'orientation'?: 'horizontal' | 'vertical'
    'disabled'?: boolean
    'class'?: string | (string | false | null | undefined)[]
    'aria-label'?: string
    'data-start-hidden'?: boolean | undefined
    'data-end-hidden'?: boolean | undefined
    'onmousedown'?: (event: MouseEvent) => void
    'onwheel'?: (event: WheelEvent) => void
    'children': Snippet
  }

  let {
    value = $bindable(),
    orientation = 'horizontal',
    disabled = false,
    class: klass,
    'aria-label': ariaLabel,
    'data-start-hidden': dataStartHidden,
    'data-end-hidden': dataEndHidden,
    onmousedown,
    onwheel,
    children,
  }: Props = $props()

  let root: HTMLDivElement | undefined
  let firstVal: string | undefined

  function attachRoot(node: HTMLDivElement) {
    root = node
    return () => {
      if (root === node) root = undefined
    }
  }

  function select(next: string) {
    if (disabled) return
    value = next
  }

  function onkeydown(event: KeyboardEvent) {
    if (disabled || !root) return
    const key = event.key
    const prevKeys = orientation === 'vertical' ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowUp']
    const nextKeys = orientation === 'vertical' ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowDown']
    let dir: number | 'first' | 'last' | null = null
    if (nextKeys.includes(key)) dir = 1
    else if (prevKeys.includes(key)) dir = -1
    else if (key === 'Home') dir = 'first'
    else if (key === 'End') dir = 'last'
    if (dir === null) return

    const items = [...root.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')]
    if (!items.length) return
    event.preventDefault()

    let target: HTMLButtonElement | undefined
    if (dir === 'first') {
      target = items[0]
    }
    else if (dir === 'last') {
      target = items[items.length - 1]
    }
    else {
      const idx = items.indexOf(document.activeElement as HTMLButtonElement)
      target = items[(idx + dir + items.length) % items.length]
    }
    if (!target) return
    const next = target.dataset.radioValue
    if (next !== undefined) select(next)
    target.focus()
  }

  setContext<RadioContext>(RADIO_CTX, {
    get value() { return value },
    get disabled() { return disabled },
    get orientation() { return orientation },
    get hasMatch() { return value !== '' },
    select,
    registerFirst(val: string) {
      if (firstVal === undefined) firstVal = val
      return firstVal === val
    },
  })
</script>

<div
  role='radiogroup'
  tabindex={-1}
  aria-label={ariaLabel}
  aria-orientation={orientation}
  aria-disabled={disabled || undefined}
  data-start-hidden={dataStartHidden}
  data-end-hidden={dataEndHidden}
  class={klass}
  {onmousedown}
  {onwheel}
  {onkeydown}
  {@attach attachRoot}
>
  {@render children()}
</div>
