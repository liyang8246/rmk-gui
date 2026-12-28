<script module lang='ts'>
  import { lazy } from './lib/lazy'

  const workspace = lazy(() => import('./components/Workspace.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import type { ConnectionMethod } from './pages/Connect.svelte'
  import { tick } from 'svelte'
  import { prefersReducedMotion } from 'svelte/motion'
  import { macTitlebar } from './lib/titlebar'
  import Toaster from './lib/Toaster.svelte'
  import Connect from './pages/Connect.svelte'
  import { deviceStore, keyboardStore } from './stores'

  let method = $state<ConnectionMethod>('usb')
  let inactive = $state(!document.hasFocus())
  const connected = $derived(keyboardStore.connection?.phase === 'connected')
  const showWorkspace = $derived(connected || keyboardStore.isDemo)
  // Swapping keyboards rebuilds the workspace so layer selection and undo history reset cleanly.
  const deviceId = $derived(keyboardStore.device?.info.serial_number.trim() ?? '')

  // When the old connection closes, carry the device list into the standalone view.
  function moveDeviceList() {
    if (showWorkspace) return
    const region = document.querySelector('.device-switcher .connect-region')
    if (!region) return
    const before = region.getBoundingClientRect()
    const scrollTop = region.querySelector('.connect-stack')?.scrollTop ?? 0
    void tick().then(() => {
      const next = document.querySelector('.connect-page .connect-region')
      if (!next) return
      const nextStack = next.querySelector('.connect-stack')
      if (nextStack) nextStack.scrollTop = scrollTop
      if (prefersReducedMotion.current) return
      const after = next.getBoundingClientRect()
      const dx = before.left - after.left + (before.width - after.width) / 2
      const dy = before.top - after.top
      next.closest('.connect-inner')?.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 250, easing: 'cubic-bezier(.2, .8, .2, 1)' },
      )
    })
  }

  $effect.pre(moveDeviceList)
  void deviceStore.boot()
</script>

<svelte:window onblur={() => (inactive = true)} onfocus={() => (inactive = false)} />

<div
  class='absolute inset-0 flex flex-col overflow-hidden desktop-backplate'
  data-macos={macTitlebar || undefined}
  data-inactive={inactive || undefined}
>
  {#if showWorkspace}
    {#if workspace.current}
      {@const WorkspaceView = workspace.current}
      {#key deviceId}
        <WorkspaceView bind:method />
      {/key}
    {:else}
      {#await workspace.load() then WorkspaceView}
        {#key deviceId}
          <WorkspaceView bind:method />
        {/key}
      {/await}
    {/if}
  {:else}
    <div class='relative flex-1'>
      <Connect bind:method ondemo={() => void workspace.load()} />
    </div>
  {/if}

  <Toaster />
</div>
