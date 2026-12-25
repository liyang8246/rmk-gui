<script lang='ts'>
  import type { Snippet } from 'svelte'
  import Icon from '@iconify/svelte'
  import { Dialog } from 'bits-ui'
  import { tick } from 'svelte'
  import { restoreDialogFocus } from '../../lib/dialog-focus'
  import IconBtn from './IconBtn.svelte'

  interface Props {
    title: string
    subtitle?: string
    slim?: boolean
    class?: string
    origin?: HTMLElement | null
    current?: string
    tools?: Snippet
    onback?: () => void
    onremove?: () => void
    onclose: () => void
    children: Snippet<[close: () => void]>
  }

  const { title, subtitle, current, tools, onback, onremove, slim = false, class: klass, origin, onclose, children }: Props = $props()
  const animated = $derived(!slim || !!origin)
  let open = $state(true)
  let trigger: HTMLElement | null = null
  let row: Element | null = null
  let neighbor: Element | null = null

  function close() {
    open = false
  }

  function focusCategory(event: Event) {
    if (slim) return
    const category = document.querySelector<HTMLElement>('.picker-dialog .picker-tabs [aria-checked="true"]')
    if (!category) return
    event.preventDefault()
    category.focus({ preventScroll: true })
  }

  async function restoreFocus(event: Event) {
    if (!trigger) return
    event.preventDefault()
    // Saving a macro step or adding the first key can replace the original button.
    await tick()
    const nearby = row?.isConnected ? row : neighbor
    const target = trigger.isConnected && !trigger.matches(':disabled')
      ? trigger
      : document.querySelector<HTMLElement>('.rule-key[data-state="target"]')
        ?? nearby?.querySelector<HTMLElement>('.rule-key:enabled')
        ?? document.querySelector<HTMLElement>('.page-actions button:enabled')
    restoreDialogFocus(target)
  }

  function position(node: HTMLElement) {
    const workspace = document.querySelector('.desktop-content')
    if (!workspace) return
    if (origin) {
      trigger = origin
    }
    else if (!slim) {
      trigger = workspace.querySelector<HTMLElement>('.rule-key[data-state="target"], [data-picker-origin] > button, .board-space button:focus')
      row = trigger?.closest('.rule-row, .rule-group') ?? null
      neighbor = (row?.nextElementSibling?.matches('.rule-row') ? row.nextElementSibling : row?.previousElementSibling) ?? null
    }
    const update = () => {
      const target = trigger?.getBoundingClientRect()
      if (slim) {
        node.parentElement?.style.setProperty('--rail-width', getComputedStyle(workspace.parentElement!).getPropertyValue('--sidebar-width'))
        if (target) node.style.transformOrigin = `${target.left + target.width / 2 - node.offsetLeft}px ${target.top + target.height / 2 - node.offsetTop}px`
        return
      }
      const area = workspace.getBoundingClientRect()
      const width = node.offsetWidth
      const height = node.offsetHeight
      const edge = Math.min(36, (window.innerWidth - width) / 2)
      const inset = area.left - Number.parseFloat(getComputedStyle(workspace).marginLeft)
      const left = Math.min((inset + window.innerWidth - width) / 2, window.innerWidth - width - edge)
      let top = (window.innerHeight - height) / 2
      if (target) {
        const below = target.bottom + 14
        const above = target.top - height - 14
        if (below + height <= window.innerHeight - 15) top = Math.max(top, below)
        else if (above >= 15) top = Math.min(top, above)
      }
      top = Math.max(20, Math.min(top, window.innerHeight - height - 22))
      node.style.left = `${Math.round(left)}px`
      node.style.top = `${Math.round(top)}px`
      if (target) {
        const x = target.left + target.width / 2 - left
        const y = target.top + target.height / 2 - top
        node.style.transformOrigin = `${x}px ${y}px`
      }
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    observer.observe(workspace)
    // The picker gets its initial position before paint from the resize observer.
    if (slim) update()
    return () => observer.disconnect()
  }
</script>

<Dialog.Root bind:open onOpenChangeComplete={(value) => { if (!value) onclose() }}>
  <Dialog.Portal>
    <Dialog.Overlay class='dialog-shade' data-anchored={animated || undefined} inert={!open} />
    <div class={slim ? 'dialog-frame' : 'contents'}>
      <Dialog.Content
        class={['desktop-dialog', slim ? 'compact-dialog' : 'picker-dialog', klass]}
        data-anchored={animated || undefined}
        preventScroll={!animated}
        inert={!open}
        onOpenAutoFocus={focusCategory}
        onCloseAutoFocus={restoreFocus}
        onEscapeKeydown={onback
          ? (event) => {
            event.preventDefault()
            onback()
          }
          : undefined}
        {@attach position}
      >
        <div class='dialog-header'>
          {#if onback}
            <IconBtn icon='rmk:arrow-left' title='Back' onclick={onback} />
          {/if}
          <Dialog.Title class='dialog-title'>
            {#if !slim && !onback}<Icon icon='rmk:keyboard' width={18} />{/if}
            {title}
          </Dialog.Title>
          {#if subtitle}
            <Dialog.Description class='dialog-subtitle'>
              <span>{subtitle}</span>
              {#if current}<span>·</span><span>{current}</span>{/if}
            </Dialog.Description>
          {/if}
          <div class='dialog-tools'>
            {@render tools?.()}
            {#if onremove}
              <button type='button' class='desktop-hover desktop-action' onclick={() => {
                onremove?.()
                close()
              }}>
                <Icon icon='lucide:minus' width={13} />Remove trigger
              </button>
            {/if}
            <IconBtn icon='rmk:x' title='Close' onclick={close} />
          </div>
        </div>
        <div class='dialog-content'>
          {@render children(close)}
        </div>
      </Dialog.Content>
    </div>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global([data-picker-origin] > button) {
    outline: 2px solid var(--accent-line);
    outline-offset: 1px;
  }

  :global(.dialog-shade[data-anchored]) { z-index: 91; }

  @media (prefers-reduced-motion: no-preference) {
    :global([data-anchored]) {
      transition: opacity 180ms ease-out, transform 180ms cubic-bezier(.2, .8, .2, 1);
    }

    :global([data-anchored][data-state='closed']) {
      opacity: 0;
      transition-duration: 150ms;
      transition-timing-function: ease-in;
    }

    :global(.desktop-dialog[data-anchored][data-state='closed']) { transform: scale(.94); }

    @starting-style {
      :global([data-anchored]) { opacity: 0; }
      :global(.desktop-dialog[data-anchored]) { transform: scale(.94); }
    }
  }
</style>
