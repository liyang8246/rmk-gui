<script module lang='ts'>
  import type LayoutProjectionComponent from '../components/LayoutProjection.svelte'
  import type DialogComponent from '../components/ui/Dialog.svelte'
  import type IconBtnComponent from '../components/ui/IconBtn.svelte'
  import { lazy } from '../lib/lazy'

  export type ConnectionMethod = 'usb' | 'ble'

  interface SwitcherParts {
    Dialog: typeof DialogComponent
    IconBtn: typeof IconBtnComponent
    LayoutProjection: typeof LayoutProjectionComponent
  }

  const switcher = lazy<SwitcherParts>(() =>
    Promise.all([
      import('../components/ui/Dialog.svelte'),
      import('../components/ui/IconBtn.svelte'),
      import('../components/LayoutProjection.svelte'),
    ]).then(([d, i, l]) => ({ Dialog: d.default, IconBtn: i.default, LayoutProjection: l.default })),
  )
</script>

<script lang='ts'>
  import type { TransportInfo, Variant } from '../rynk'
  import { isTauri } from '@tauri-apps/api/core'
  import CrystalLogo from '../components/CrystalLogo.svelte'
  import Button from '../components/ui/Button.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import { aimKey } from '../lib/key-reflection'
  import { screens } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
  import { deviceStore, keyboardStore } from '../stores'

  interface Props {
    trigger?: HTMLButtonElement
    onback?: () => void
    ondemo?: () => void
    variant?: Variant
  }

  const { trigger, onback, ondemo, variant }: Props = $props()
  const switchTitleId = $props.id()
  let open = $state(true)

  const METHODS = [
    { value: 'usb', label: 'USB', icon: 'rmk:usb' },
    { value: 'ble', label: 'Bluetooth', icon: 'rmk:bluetooth' },
  ] as const satisfies readonly { value: ConnectionMethod, label: string, icon: string }[]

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
      ? 'Pair and connect the keyboard in your system’s Bluetooth settings, then scan again.'
      : 'Pair the keyboard in your system’s Bluetooth settings, then connect below.',
  }
  const available = $derived(deviceStore.browserTransports)
  const method = $derived(deviceStore.method)
  const canPick = $derived(!native && available.includes(PICKS[method]))
  const found = $derived(deviceStore.visibleDevices)
  const waiting = $derived(keyboardStore.connection?.phase === 'waiting')
  const busy = $derived(keyboardStore.connection?.phase === 'connecting' || deviceStore.connecting !== null)

  function selectMethod(next: ConnectionMethod) {
    deviceStore.method = next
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

{#snippet stripLead(device: typeof found[number], active: boolean, detail?: string, Projection?: typeof LayoutProjectionComponent)}
  <span class='connect-strip-ic'>
    {#if active && variant && Projection}
      <Projection {variant} class='h-5 w-8' />
    {:else}
      <Icon icon='rmk:keyboard' width={20} />
    {/if}
  </span>
  <div class='connect-strip-text'>
    <b class='truncate'>{device.label}</b>
    {#if detail}<span aria-live='polite'>{detail}</span>{/if}
  </div>
{/snippet}

{#snippet devices(Projection?: typeof LayoutProjectionComponent)}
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
              {@render stripLead(device, false, 'Waiting for keyboard…', Projection)}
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
              {@render stripLead(device, active, device.kind === 'tcp' ? KIND_LABELS.tcp : undefined, Projection)}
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
    {:else}
      <div class='connect-empty-hairline'>
        {#if method === 'ble' && deviceStore.bleUnavailable}
          <b>Bluetooth unavailable</b>
          <span>Turn on Bluetooth and allow access in system settings, then scan again.</span>
        {:else}
          <b>No {method === 'usb' ? 'USB' : 'Bluetooth'} keyboards found</b>
          <span>{HINTS[method]}</span>
        {/if}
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
          ondemo?.()
          screens.go('keymap')
          keyboardStore.startDemo()
        }}
      >
        Try a demo keyboard
      </button>
    {:else}
      <Button disabled={busy} onclick={() => {
        ondemo?.()
        screens.go('keymap')
        keyboardStore.startDemo()
      }}>Try a demo keyboard</Button>
    {/if}
    {#if canPick}
      <Button variant={found.length ? 'outline' : 'brand'} disabled={busy} onclick={() => deviceStore.pick(PICKS[method])}>
        <Icon icon={found.length ? 'rmk:plus' : 'rmk:arrow-right'} width={found.length ? 13 : 15} />
        {deviceStore.connecting === `web-${PICKS[method]}` ? 'Connecting…' : found.length ? 'Connect new keyboard' : 'Connect keyboard'}
      </Button>
    {:else if !native}
      <span class='text-xs text-muted-foreground'>This browser has no {KIND_LABELS[method]} support.</span>
    {/if}
  </div>
{/snippet}

{#snippet switcherDialog(parts: SwitcherParts)}
  {@const Dialog = parts.Dialog}
  {@const IconBtn = parts.IconBtn}
  <Dialog
    bind:open
    overlayClass='dialog-shade switch-shade'
    contentClass='desktop-dialog device-switcher'
    titleId={switchTitleId}
    onOpenChangeComplete={(value) => { if (!value) onback?.() }}
    onCloseAutoFocus={event => event.preventDefault()}
    attachContent={anchor}
  >
    <div class='dialog-header'>
      <h2 id={switchTitleId} class='dialog-title'>Switch keyboard</h2>
      <div class='dialog-tools'>
        <IconBtn icon='rmk:x' title='Back to workspace' onclick={() => (open = false)} />
      </div>
    </div>
    <div class='switch-body'>
      {@render devices(parts.LayoutProjection)}
    </div>
  </Dialog>
{/snippet}

{#if trigger}
  {#if switcher.current}
    {@render switcherDialog(switcher.current)}
  {:else}
    {#await switcher.load() then parts}
      {@render switcherDialog(parts)}
    {:catch}
      <div class='
        absolute inset-0 z-50 flex items-center justify-center gap-3
        desktop-backplate
      ' role='alert'>
        Could not load the keyboard list.
        <Button onclick={onback}>Back to workspace</Button>
        <Button onclick={() => location.reload()}>Reload</Button>
      </div>
    {/await}
  {/if}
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
