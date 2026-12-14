<script lang='ts'>
  import type { Snippet } from 'svelte'
  import Icon from '@iconify/svelte'
  import { Dialog } from 'bits-ui'
  import IconBtn from './IconBtn.svelte'

  interface Props {
    title: string
    subtitle?: string
    slim?: boolean
    current?: string
    tools?: Snippet
    onremove?: () => void
    onclose: () => void
    children: Snippet<[close: () => void]>
  }

  const { title, subtitle, current, tools, onremove, slim = false, onclose, children }: Props = $props()
  let open = $state(true)

  function close() {
    open = false
  }

  function position(node: HTMLElement) {
    const workspace = document.querySelector('.desktop-content')
    if (!workspace) return
    const update = () => {
      const style = getComputedStyle(workspace)
      if (slim) {
        node.parentElement?.style.setProperty('--rail-width', style.getPropertyValue('--sidebar-width'))
        return
      }
      const area = workspace.getBoundingClientRect()
      const width = node.offsetWidth
      const height = node.offsetHeight
      const edge = Math.min(36, (window.innerWidth - width) / 2)
      const origin = area.left - Number.parseFloat(style.marginLeft)
      const left = Math.min((origin + window.innerWidth - width) / 2, window.innerWidth - width - edge)
      const target = workspace.querySelector('.combo-rule-row [data-state="target"]')?.getBoundingClientRect()
      let top = (window.innerHeight - height) / 2
      if (target) {
        const below = target.bottom + 14
        const above = target.top - height - 14
        if (below + height <= window.innerHeight - 15) top = Math.max(top, below)
        else if (above >= 15) top = Math.min(top, above)
      }
      node.style.left = `${Math.round(left)}px`
      node.style.top = `${Math.round(Math.max(20, Math.min(top, window.innerHeight - height - 22)))}px`
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    observer.observe(workspace)
    update()
    return () => observer.disconnect()
  }
</script>

<Dialog.Root bind:open onOpenChangeComplete={(value) => { if (!value) onclose() }}>
  <Dialog.Portal>
    <Dialog.Overlay class='dialog-shade' />
    <div class={slim ? 'dialog-frame' : 'contents'}>
      <Dialog.Content class={['desktop-dialog', slim
        ? 'compact-dialog'
        : `picker-dialog`]} {@attach position}>
        <div class='dialog-header'>
          <Dialog.Title class='dialog-title'>
            {#if !slim}<Icon icon='rmk:keyboard' width={18} />{/if}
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
              <button type='button' class='desktop-hover desktop-action' onclick={onremove}>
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
