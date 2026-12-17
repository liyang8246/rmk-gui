<script module lang='ts'>
  export type ConnectionMethod = 'usb' | 'ble'
</script>

<script lang='ts'>
  import type { TransportInfo, Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { isTauri } from '@tauri-apps/api/core'
  import { Dialog } from 'bits-ui'
  import logo from '../assets/img/logo.svg'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import { screens } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
  import { deviceStore, keyboardStore } from '../stores'

  interface Props {
    method: ConnectionMethod
    trigger?: HTMLButtonElement
    onback?: () => void
    variant?: Variant
  }

  let { method: selected = $bindable(), trigger, onback, variant }: Props = $props()
  let open = $state(true)

  const METHODS = [
    { value: 'usb', label: 'USB', icon: 'rmk:usb' },
    { value: 'ble', label: 'Bluetooth', icon: 'rmk:bluetooth' },
  ] as const satisfies readonly { value: ConnectionMethod, label: string, icon: string }[]

  /// `Segmented` reconciles by item identity, so hand it one stable array.
  const METHOD_ITEMS = [...METHODS]

  /// Which tab lists a transport. The debug-only TCP transport rides with USB
  /// rather than becoming unreachable, and WebHID is how the browser reaches
  /// an already-bonded Bluetooth board.
  const TAB_OF: Record<TransportInfo['kind'], ConnectionMethod> = {
    usb: 'usb',
    tcp: 'usb',
    ble: 'ble',
    hid: 'ble',
  }

  const KIND_LABELS: Record<TransportInfo['kind'], string> = {
    usb: 'USB',
    ble: 'Bluetooth',
    tcp: 'Network',
    hid: 'Bluetooth',
  }

  /// In the browser only a picker can open a device, and it must run inside the
  /// click. `hid` is the Bluetooth path: Web Bluetooth would demand its own
  /// pairing and cannot see the bond the OS already holds.
  const PICKS: Record<ConnectionMethod, 'usb' | 'hid'> = { usb: 'usb', ble: 'hid' }

  const native = isTauri()

  /// What to try when a tab is empty. Native scans the radio itself, so its
  /// hint is about the keyboard; the browser build must explain the OS bond
  /// it rides on instead.
  const HINTS: Record<ConnectionMethod, string> = {
    usb: 'Plug the keyboard in over USB.',
    ble: native
      ? 'Turn the keyboard on and bring it in range.'
      : 'Pair the keyboard in your system’s Bluetooth settings, then select it here.',
  }
  const available = $derived(deviceStore.browserTransports)
  // Auto-connect can start on the other tab before the user picks a transport.
  const connecting = $derived(deviceStore.devices.find(device => device.id === deviceStore.connecting))
  const method = $derived(connecting ? TAB_OF[connecting.kind] : selected)
  const canPick = $derived(!native && available.includes(PICKS[method]))
  const found = $derived(deviceStore.devices.filter(device => TAB_OF[device.kind] === method))
  const waiting = $derived(keyboardStore.connection?.phase === 'waiting')
  const busy = $derived(keyboardStore.connection?.phase === 'connecting' || deviceStore.connecting !== null)

  function selectMethod(next: ConnectionMethod) {
    selected = next
    void deviceStore.scan()
  }

  function anchor(panel: HTMLElement) {
    if (!trigger) return
    const button = trigger
    const place = () => {
      const { left, top, width } = button.getBoundingClientRect()
      panel.style.setProperty('--device-x', `${left}px`)
      panel.style.setProperty('--device-y', `${window.innerHeight - top + 8}px`)
      panel.style.transformOrigin = `${width / 2}px calc(100% + 8px)`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(button)
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  }
</script>

{#snippet devices()}
  <div class='connect-tools'>
    <Segmented items={METHOD_ITEMS} value={method} disabled={busy} onchange={selectMethod} />
    <IconBtn
      icon='rmk:refresh-cw'
      title='Scan for keyboards'
      disabled={deviceStore.scanning || busy}
      onclick={() => deviceStore.scan()}
    />
  </div>
  <div class='connect-list'>
    {#each found as device (device.id)}
      {@const active = device.id === deviceStore.connectedId}
      {@const pending = deviceStore.connecting === device.id}
      <div class='connect-device'>
        {#if active && variant}
          <LayoutProjection {variant} class='h-6 w-[38px]' />
        {:else}
          <Icon icon='rmk:keyboard' width={30} />
        {/if}
        <div class='min-w-0'>
          <b class='block truncate'>{device.label}</b>
          <span aria-live='polite'>{pending && waiting ? 'Waiting for keyboard…' : deviceStore.hasFailed(device.id) ? 'Connection failed' : KIND_LABELS[device.kind]}</span>
        </div>
        {#if pending && waiting}
          <Button onclick={() => deviceStore.disconnect()}>Cancel</Button>
        {:else}
          <Button
            variant='brand'
            disabled={busy || (active && !trigger)}
            onclick={() => active ? (open = false) : deviceStore.connect(device)}
          >
            <Icon icon='rmk:arrow-right' width={15} />
            {pending ? 'Connecting…' : active ? 'Connected' : 'Connect'}
          </Button>
        {/if}
      </div>
    {:else}
      <div class='connect-device connect-empty'>
        <div>
          <b>{deviceStore.scanning ? 'Looking for keyboards…' : `No ${method === 'usb' ? 'USB' : 'Bluetooth'} keyboards found`}</b>
          {#if !deviceStore.scanning}<span>{HINTS[method]}</span>{/if}
        </div>
      </div>
    {/each}
  </div>
  <div class='connect-actions'>
    {#if trigger}
      <Button disabled={busy} onclick={() => deviceStore.disconnect()}>
        {keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}
      </Button>
    {:else}
      <Button disabled={busy} onclick={() => {
        screens.go('keymap')
        keyboardStore.startDemo()
      }}>Try a demo keyboard</Button>
    {/if}
    {#if canPick}
      <Button variant={found.length ? 'outline' : 'brand'} disabled={busy} onclick={() => deviceStore.pick(PICKS[method])}>
        {#if !found.length}<Icon icon='rmk:arrow-right' width={15} />{/if}
        {deviceStore.connecting === `web-${PICKS[method]}` ? 'Connecting…' : found.length ? 'Choose another keyboard…' : 'Choose a keyboard…'}
      </Button>
    {:else if !native}
      <span class='text-xs text-muted-foreground'>This browser has no {KIND_LABELS[method]} support.</span>
    {/if}
  </div>
{/snippet}

{#if trigger}
  <Dialog.Root bind:open onOpenChangeComplete={(value) => { if (!value) onback?.() }}>
    <Dialog.Portal>
      <Dialog.Overlay class='dialog-shade switch-shade' />
      <Dialog.Content
        class='desktop-dialog device-switcher'
        inert={!open}
        preventScroll={false}
        onCloseAutoFocus={event => event.preventDefault()}
        {@attach anchor}
      >
        <div class='dialog-header'>
          <Dialog.Title class='dialog-title'>Switch keyboard</Dialog.Title>
          <div class='dialog-tools'>
            <IconBtn icon='rmk:x' title='Back to workspace' onclick={() => (open = false)} />
          </div>
        </div>
        <div class='switch-body'>
          {@render devices()}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
{:else}
  <div class='connect-shell desktop-shell' data-tauri-drag-region={macTitlebar}>
    <section class='connect-page desktop-pane' data-tauri-drag-region={macTitlebar}>
      <div class='connect-inner'>
        <div class='connect-heading'>
          <img src={logo} alt='RMK' width={71} />
          <h1>Connect your keyboard</h1>
        </div>
        {@render devices()}
      </div>
    </section>
  </div>
{/if}
