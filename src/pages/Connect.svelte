<script lang='ts'>
  import type { TransportInfo, Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { isTauri } from '@tauri-apps/api/core'
  import logo from '../assets/img/logo.svg'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import WorkspaceEdges from '../components/WorkspaceEdges.svelte'
  import { screens } from '../lib/screens.svelte'
  import { deviceStore, keyboardStore } from '../stores'

  const { onback, variant }: { onback?: () => void, variant?: Variant } = $props()

  type Method = 'usb' | 'ble'

  const METHODS = [
    { value: 'usb', label: 'USB', icon: 'rmk:usb' },
    { value: 'ble', label: 'Bluetooth', icon: 'rmk:bluetooth' },
  ] as const satisfies readonly { value: Method, label: string, icon: string }[]

  /// `Segmented` reconciles by item identity, so hand it one stable array.
  const METHOD_ITEMS = [...METHODS]

  /// Which tab lists a transport. The debug-only TCP transport rides with USB
  /// rather than becoming unreachable, and WebHID is how the browser reaches
  /// an already-bonded Bluetooth board.
  const TAB_OF: Record<TransportInfo['kind'], Method> = {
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
  const PICKS: Record<Method, 'usb' | 'hid'> = { usb: 'usb', ble: 'hid' }

  let method = $state<Method>('usb')

  const native = isTauri()

  /// What to try when a tab is empty. Native scans the radio itself, so its
  /// hint is about the keyboard; the browser build must explain the OS bond
  /// it rides on instead.
  const HINTS: Record<Method, string> = {
    usb: 'Plug the keyboard in over USB.',
    ble: native
      ? 'Turn the keyboard on and bring it in range.'
      : 'Pair the keyboard in your system’s Bluetooth settings, then select it here.',
  }
  const available = $derived(deviceStore.browserTransports)
  const canPick = $derived(!native && available.includes(PICKS[method]))
  /// One pass, both tabs: the stacked grid renders each tab's list on every
  /// update, and the pick-button label needs the active one.
  const lists = $derived.by(() => {
    const groups: Record<Method, TransportInfo[]> = { usb: [], ble: [] }
    for (const d of deviceStore.devices) groups[TAB_OF[d.kind]].push(d)
    return groups
  })
  const found = $derived(lists[method])
  const connecting = $derived(keyboardStore.connection?.phase === 'connecting')
  const busy = $derived(connecting || deviceStore.connecting !== null)

  function label(kind: TransportInfo['kind']): string {
    return KIND_LABELS[kind]
  }

  function selectMethod(next: Method) {
    method = next
    void deviceStore.scan()
  }
</script>

<div class='connect-shell desktop-shell'>
  <WorkspaceEdges />
  <div class='connect-chrome'>
    <div class='window-lights' aria-hidden='true'><i></i><i></i><i></i></div>
    {#if onback}
      <IconBtn icon='rmk:arrow-left' title='Back to workspace' onclick={onback} />
    {/if}
  </div>
  <section class='connect-page desktop-pane'>
    <div class='connect-inner'>
      <div class='connect-heading'>
        <img src={logo} alt='RMK' width={71} />
        <h1>{onback ? 'Switch keyboard' : 'Connect your keyboard'}</h1>
      </div>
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
          <div class='connect-device'>
            {#if active && variant}
              <LayoutProjection {variant} class='h-6 w-[38px]' />
            {:else}
              <Icon icon='rmk:keyboard' width={30} />
            {/if}
            <div class='min-w-0'>
              <b class='block truncate'>{device.label}</b>
              <span>{deviceStore.hasFailed(device.id) ? 'Connection failed' : label(device.kind)}</span>
            </div>
            <Button
              variant='brand'
              disabled={busy || (active && !onback)}
              onclick={() => active ? onback?.() : deviceStore.connect(device)}
            >
              <Icon icon='rmk:arrow-right' width={15} />
              {deviceStore.connecting === device.id ? 'Connecting…' : active ? 'Connected' : 'Connect'}
            </Button>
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
        {#if onback}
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
            {connecting ? 'Connecting…' : found.length ? 'Choose another keyboard…' : 'Choose a keyboard…'}
          </Button>
        {:else if !native}
          <span class='text-xs text-muted-foreground'>This browser has no {label(method)} support.</span>
        {/if}
      </div>
    </div>
  </section>
</div>
