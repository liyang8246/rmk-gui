<script module lang='ts'>
  import { lazy } from './lib/lazy'

  const firmware = lazy(() => import('./pages/Firmware.svelte').then(m => m.default))
  const workspace = lazy(() => import('./components/Workspace.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import { isTauri } from '@tauri-apps/api/core'
  import { tick } from 'svelte'
  import Button from './components/ui/Button.svelte'
  import { screens } from './lib/screens.svelte'
  import { macTitlebar } from './lib/titlebar'
  import { toast } from './lib/toast.svelte'
  import Toaster from './lib/Toaster.svelte'
  import Connect from './pages/Connect.svelte'
  import { deviceStore, keyboardStore } from './stores'

  let inactive = $state(!document.hasFocus())
  const connected = $derived(keyboardStore.connection?.phase === 'connected')
  const showWorkspace = $derived(connected || keyboardStore.isDemo)
  // Local drafts and undo history refer to the snapshot from which they were created.
  const workspaceKey = $derived([keyboardStore.device, keyboardStore.reloadVersion])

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
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const after = next.getBoundingClientRect()
      const dx = before.left - after.left + (before.width - after.width) / 2
      const dy = before.top - after.top
      next.closest('.connect-inner')?.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 250, easing: 'cubic-bezier(.2, .8, .2, 1)' },
      )
    })
  }

  function preload() {
    void Promise.resolve(workspace()).catch(() => {})
  }

  function preloadWhileConnecting() {
    if (keyboardStore.connection?.phase === 'connecting') preload()
  }

  function protectInput(event: FocusEvent) {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.matches('input[type=number], .macro-text')) return
    const initial = input.value
    const warn = (event: BeforeUnloadEvent) => {
      if (document.activeElement === input && input.value !== initial) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    input.addEventListener('blur', () => window.removeEventListener('beforeunload', warn), { once: true })
  }

  function protectSession() {
    const lock = keyboardStore.status?.lockStatus
    const unlocked = lock && !lock.locked && lock.key_positions.length > 0
    if (!deviceStore.firmwareBusy && !unlocked && !keyboardStore.writing && !screens.pendingText()) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      if (unlocked) toast.warning('Lock or disconnect the keyboard before leaving.')
    }
    // A closing tab can only attempt the lock. The firmware may outlive the browser.
    const lockOnExit = () => {
      if (unlocked) void keyboardStore.lock()
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('pagehide', lockOnExit)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('pagehide', lockOnExit)
    }
  }

  $effect.pre(moveDeviceList)
  $effect(preloadWhileConnecting)
  if (isTauri()) {
    void import('@tauri-apps/api/event').then(({ listen, emit }) =>
      listen('close-keyboard', async () => {
        if (deviceStore.firmwareBusy) {
          toast.warning('Wait for the firmware update to finish.')
          return emit('keyboard-closed', false)
        }
        if (!screens.canLeaveKeyboard('after-writes')) return emit('keyboard-closed', false)
        const input = document.activeElement
        if (input instanceof HTMLInputElement && !input.reportValidity()) return emit('keyboard-closed', false)
        const saved = await keyboardStore.closeWindow(() => {
          if (input instanceof HTMLInputElement) input.blur()
        })
        await emit('keyboard-closed', saved)
      }))
  }
  else {
    $effect(protectSession)
  }
  void deviceStore.boot()
</script>

<svelte:document onfocusin={isTauri() ? undefined : protectInput} />
<svelte:window onblur={() => (inactive = true)} onfocus={() => (inactive = false)} />

<div
  class='absolute inset-0 flex flex-col overflow-hidden desktop-backplate'
  data-macos={macTitlebar || undefined}
  data-inactive={inactive || undefined}
>
  {#if deviceStore.firmware}
    {#await firmware() then Firmware}
      <Firmware />
    {:catch}
      <div class='m-auto flex items-center gap-3' role='alert'>
        Could not load firmware updates.
        <Button onclick={() => deviceStore.closeFirmware()}>Back to keyboards</Button>
      </div>
    {/await}
  {:else if showWorkspace}
    {#await workspace() then WorkspaceView}
      {#key workspaceKey}
        <WorkspaceView />
      {/key}
    {:catch}
      <div class='m-auto flex items-center gap-3' role='alert'>
        Could not load the workspace.
        <Button onclick={() => location.reload()}>Reload</Button>
        <Button onclick={() => deviceStore.disconnect()}>{keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}</Button>
      </div>
    {/await}
  {:else}
    <div class='relative flex-1'>
      <Connect {preload} />
    </div>
  {/if}

  <Toaster />
</div>
