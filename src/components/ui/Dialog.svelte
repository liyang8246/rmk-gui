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
    onOpenChangeComplete?: (open: boolean) => void
    onOpenAutoFocus?: (event: Event) => void
    onCloseAutoFocus?: (event: Event) => void
    onEscapeKeydown?: (event: KeyboardEvent) => void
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
    onOpenChangeComplete,
    onOpenAutoFocus,
    onCloseAutoFocus,
    onEscapeKeydown,
    attachContent,
    children,
  }: Props = $props()

  const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])'

  let contentEl: HTMLDivElement | undefined
  let overlayEl: HTMLDivElement | undefined
  let previouslyFocused: HTMLElement | null = null
  let closing = false

  function focusables(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el =>
      !el.closest('[hidden], [inert]') && el.offsetParent !== null,
    )
  }

  function finishClose() {
    if (closing) return
    closing = true
    const event = new Event('closeautofocus', { cancelable: true })
    onCloseAutoFocus?.(event)
    if (!event.defaultPrevented && previouslyFocused?.isConnected) {
      previouslyFocused.focus({ preventScroll: true })
    }
    const nodes = [contentEl, overlayEl].filter((n): n is HTMLDivElement => !!n)
    const animations = nodes.flatMap(n => n.getAnimations())
    if (animations.length === 0) {
      onOpenChangeComplete?.(false)
      return
    }
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (contentEl?.isConnected) onOpenChangeComplete?.(false)
    })
  }

  function portal(node: HTMLElement) {
    previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.appendChild(node)
    return () => node.remove()
  }

  function attachOverlay(node: HTMLDivElement) {
    overlayEl = node
    return () => {
      if (overlayEl === node) overlayEl = undefined
    }
  }

  function initFocus(node: HTMLDivElement) {
    contentEl = node
    const cleanup = attachContent?.(node)
    const frame = requestAnimationFrame(() => {
      if (!open || !node.isConnected) return
      const event = new Event('openautofocus', { cancelable: true })
      onOpenAutoFocus?.(event)
      if (!event.defaultPrevented) {
        const first = node.querySelector<HTMLElement>('[data-initial-focus]') ?? focusables(node)[0]
        ;(first ?? node).focus({ preventScroll: true })
      }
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
      onEscapeKeydown?.(event)
      if (!event.defaultPrevented) {
        event.preventDefault()
        open = false
      }
      return
    }
    if (event.key !== 'Tab' || !contentEl) return
    const list = focusables(contentEl)
    if (!list.length) {
      event.preventDefault()
      contentEl.focus({ preventScroll: true })
      return
    }
    const first = list[0]!
    const last = list[list.length - 1]!
    const active = document.activeElement
    if (event.shiftKey) {
      if (active === first || !contentEl.contains(active)) {
        event.preventDefault()
        last.focus()
      }
    }
    else if (active === last || !contentEl.contains(active)) {
      event.preventDefault()
      first.focus()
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
    {@attach attachOverlay}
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
