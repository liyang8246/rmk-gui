<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { onDestroy } from 'svelte'

  interface Props {
    open: boolean
    overlayClass?: string
    contentClass?: string | (string | false | null | undefined)[]
    frameClass?: string
    anchored?: boolean
    titleId?: string
    descriptionId?: string
    onclose?: () => void
    onback?: () => void
    initialFocus?: string
    restoreFocus?: (previous: HTMLElement | null) => void
    attachContent?: Attachment<HTMLElement>
    children: Snippet
  }

  let {
    open = $bindable(),
    overlayClass = 'dialog-shade',
    contentClass = 'desktop-dialog',
    frameClass,
    anchored,
    titleId,
    descriptionId,
    onclose,
    onback,
    initialFocus = '[data-initial-focus]',
    restoreFocus,
    attachContent,
    children,
  }: Props = $props()

  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]'

  let contentEl: HTMLDivElement | undefined
  let overlayEl: HTMLDivElement | undefined
  let previouslyFocused: HTMLElement | null = null
  let closing = false

  function focusables(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      if (el.tabIndex < 0 || el.matches(':disabled') || el.offsetParent === null) return false
      return !el.closest('[hidden], [inert], details:not([open]) > :not(summary)')
    })
  }

  function finishClose() {
    if (closing) return
    closing = true
    restoreFocus?.(previouslyFocused)
    const nodes = [contentEl, overlayEl].filter((n): n is HTMLDivElement => !!n)
    const animations = nodes.flatMap(n => n.getAnimations())
    if (animations.length === 0) {
      onclose?.()
      return
    }
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (contentEl?.isConnected) onclose?.()
    })
  }

  function portal(node: HTMLElement) {
    previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.appendChild(node)
    return () => node.remove()
  }

  function initFocus(node: HTMLDivElement) {
    contentEl = node
    const cleanup = attachContent?.(node)
    const frame = requestAnimationFrame(() => {
      if (!open || !node.isConnected) return
      const first = node.querySelector<HTMLElement>(initialFocus) ?? focusables(node)[0] ?? node
      first.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
      cleanup?.()
      if (contentEl === node) contentEl = undefined
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if (!open) return
    if (event.key === 'Escape') {
      if (event.defaultPrevented) return
      event.preventDefault()
      if (onback) onback()
      else open = false
      return
    }
    if (event.key !== 'Tab' || !contentEl) return
    const list = focusables(contentEl)
    const first = list[0] ?? contentEl
    const last = list[list.length - 1] ?? contentEl
    const active = document.activeElement
    if (!list.length || active === (event.shiftKey ? first : last) || !contentEl.contains(active)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus({ preventScroll: !list.length })
    }
  }

  function watchClose() {
    if (!open) finishClose()
  }

  onDestroy(() => {
    closing = true
  })
</script>

<svelte:window {onkeydown} />

<div class='contents' {@attach portal}>
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={overlayClass}
    data-state={open ? 'open' : 'closed'}
    data-anchored={anchored || undefined}
    inert={!open}
    onclick={() => (open = false)}
    {@attach (node) => { overlayEl = node }}
  ></div>
  <div class={frameClass ?? 'contents'}>
    <div
      role='dialog'
      aria-modal='true'
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      tabindex='-1'
      class={contentClass}
      data-state={open ? 'open' : 'closed'}
      data-anchored={anchored || undefined}
      inert={!open}
      {@attach initFocus}
      {@attach watchClose}
    >
      {@render children()}
    </div>
  </div>
</div>
