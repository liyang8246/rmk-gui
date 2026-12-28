<script module lang='ts'>
  export type ConnectionMethod = 'usb' | 'ble'
</script>

<script lang='ts'>
  import type { TransportInfo, Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { isTauri } from '@tauri-apps/api/core'
  import { Dialog } from 'bits-ui'
  import CrystalLogo from '../components/CrystalLogo.svelte'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import { aimKey } from '../lib/key-reflection'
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

  // WebHID reaches OS-bonded Bluetooth boards without forcing a separate Web Bluetooth pairing.
  const PICKS: Record<ConnectionMethod, 'usb' | 'hid'> = { usb: 'usb', ble: 'hid' }

  const native = isTauri()

  const HINTS: Record<ConnectionMethod, string> = {
    usb: 'Plug the keyboard in over USB.',
    ble: native
      ? 'Turn the keyboard on and bring it in range.'
      : 'Pair the keyboard in your system’s Bluetooth settings, then connect below.',
  }
  const PICK_HINTS: Record<ConnectionMethod, string> = {
    usb: 'Select a device in your browser',
    ble: 'Pair in system Bluetooth settings, then select here',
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

{#snippet controls()}
  <div class='connect-tools'>
    <Segmented
      variant='compact'
      label='Connection method'
      items={METHODS}
      value={method}
      disabled={busy}
      onchange={selectMethod}
    />
    <button
      type='button'
      class='desktop-hover connect-refresh'
      title='Scan for keyboards'
      aria-label='Scan for keyboards'
      data-scanning={deviceStore.scanning || undefined}
      disabled={deviceStore.scanning || busy}
      onclick={() => deviceStore.scan()}
    >
      <Icon icon='rmk:refresh-cw' width={14} height={14} />
    </button>
  </div>
{/snippet}

{#snippet stripLead(device: typeof found[number], active: boolean, detail?: string)}
  <span class='connect-strip-ic'>
    {#if active && variant}
      <LayoutProjection {variant} class='h-5 w-8' />
    {:else}
      <Icon icon='rmk:keyboard' width={20} />
    {/if}
  </span>
  <div class='connect-strip-text'>
    <b class='truncate'>{device.label}</b>
    {#if detail}<span aria-live='polite'>{detail}</span>{/if}
  </div>
{/snippet}

{#snippet devices()}
  <div class='connect-bar'>
    <span class='connect-section-label'>Keyboards</span>
    {@render controls()}
  </div>

  <div class='connect-region'>
    {#if found.length > 0}
      <div class='connect-stack'>
        {#each found as device (device.id)}
          {@const active = device.id === deviceStore.connectedId}
          {@const pending = deviceStore.connecting === device.id}
          {@const failed = deviceStore.hasFailed(device.id)}
          {#if pending && waiting}
            <div class='key-surface connect-strip cursor-default' data-state='target'>
              {@render stripLead(device, false, 'Waiting for keyboard…')}
              <div class='ml-auto'>
                <Button onclick={() => deviceStore.disconnect()}>Cancel</Button>
              </div>
            </div>
          {:else}
            <button
              type='button'
              class='key-surface connect-strip'
              data-state={active ? 'target' : 'rest'}
              disabled={busy || (active && !trigger)}
              onpointerenter={aimKey}
              onpointermove={aimKey}
              onpointerdown={aimKey}
              onclick={() => active ? (open = false) : deviceStore.connect(device)}
            >
              {@render stripLead(device, active, device.kind === 'tcp' ? KIND_LABELS.tcp : undefined)}
              <span class='connect-strip-go'>
                {#if pending}
                  Connecting…
                {:else if active}
                  Connected
                {:else}
                  {#if failed}<span class='status-exception' aria-live='polite'>Connection failed</span>{/if}
                  <Icon icon='rmk:chevron-right' width={15} />
                {/if}
              </span>
            </button>
          {/if}
        {/each}
      </div>
    {:else if deviceStore.scanning}
      <div class='connect-stack'>
        <div class='connect-skeleton' role='status' aria-live='polite'>
          <span class='connect-strip-ic connect-skeleton-ic' aria-hidden='true'>
            <Icon icon='rmk:keyboard' width={20} />
          </span>
          <span class='connect-skeleton-bar' aria-hidden='true'></span>
          <span class='connect-skeleton-status'>
            <i aria-hidden='true'></i>
            Scanning…
          </span>
        </div>
      </div>
    {:else if canPick}
      <div class='connect-picker-hairline'>
        <button
          type='button'
          class='key-surface connect-strip'
          data-state='rest'
          disabled={busy}
          onpointerenter={aimKey}
          onpointermove={aimKey}
          onpointerdown={aimKey}
          onclick={() => deviceStore.pick(PICKS[method])}
        >
          <span class='connect-strip-ic' aria-hidden='true'>
            <Icon icon='rmk:keyboard' width={20} />
          </span>
          <span class='connect-strip-text'>
            <b>Choose keyboard</b>
            <span>{PICK_HINTS[method]}</span>
          </span>
          <span class='connect-strip-go'>
            {#if deviceStore.connecting === `web-${PICKS[method]}`}
              Connecting…
            {:else}
              <Icon icon='rmk:chevron-right' width={15} />
            {/if}
          </span>
        </button>
      </div>
    {:else}
      <div class='connect-empty-hairline'>
        <b>No {method === 'usb' ? 'USB' : 'Bluetooth'} keyboards found</b>
        <span>{HINTS[method]}</span>
      </div>
    {/if}
  </div>

  <div class='connect-actions'>
    {#if trigger}
      <Button disabled={busy} onclick={() => deviceStore.disconnect()}>
        {keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}
      </Button>
    {:else if canPick}
      <button
        type='button'
        class='desktop-hover connect-quiet'
        disabled={busy}
        onclick={() => {
          screens.go('keymap')
          keyboardStore.startDemo()
        }}
      >
        Try a demo keyboard
      </button>
    {:else}
      <Button disabled={busy} onclick={() => {
        screens.go('keymap')
        keyboardStore.startDemo()
      }}>Try a demo keyboard</Button>
    {/if}
    {#if canPick && found.length > 0}
      <Button variant='outline' disabled={busy} onclick={() => deviceStore.pick(PICKS[method])}>
        <Icon icon='rmk:plus' width={13} />
        {deviceStore.connecting === `web-${PICKS[method]}` ? 'Connecting…' : 'Connect new keyboard'}
      </Button>
    {:else if !canPick && !native}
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
        <h1 class='sr-only'>Connect your keyboard</h1>
        <div class='connect-hero'>
          <CrystalLogo />
        </div>
        {@render devices()}
      </div>
    </section>
  </div>
{/if}
