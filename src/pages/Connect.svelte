<script lang='ts'>
  import type { TransportInfo } from '../rynk'
  import Icon from '@iconify/svelte'
  import { isTauri } from '@tauri-apps/api/core'
  import logo from '../assets/img/logo.svg'
  import Button from '../components/ui/Button.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import { screens } from '../lib/screens.svelte'
  import { deviceStore, keyboardStore } from '../stores'

  const { onback }: { onback?: () => void } = $props()

  type Method = 'usb' | 'ble'

  const METHODS = [
    { value: 'usb', label: 'USB', icon: 'lucide:usb' },
    { value: 'ble', label: 'Bluetooth', icon: 'lucide:bluetooth' },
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
      : 'Pair it with this computer first — the browser only reaches bonded keyboards.',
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

<div class='
  absolute inset-[11px] grid place-items-center overflow-y-auto desktop-pane
  px-5 py-8
'>
  {#if onback}
    <div class='absolute top-3 left-3'>
      <IconBtn icon='lucide:arrow-left' title='Back to workspace' onclick={onback} />
    </div>
  {/if}
  <div class='w-full max-w-[460px]'>
    <img class='mx-auto mb-3 h-10 w-auto' src={logo} alt='RMK' />
    <h1 class='
      mb-6 text-center text-xl font-semibold tracking-tight text-foreground
    '>
      {onback ? 'Switch keyboard' : 'Connect your keyboard'}
    </h1>

    <div class='mb-3 flex items-center justify-between'>
      <Segmented items={METHOD_ITEMS} value={method} height={25} disabled={busy} onchange={selectMethod} />
      <IconBtn
        icon='lucide:refresh-cw'
        title='Scan for keyboards'
        disabled={deviceStore.scanning || busy}
        onclick={() => deviceStore.scan()}
      />
    </div>

    <div class='grid min-h-[64px] border-y border-border'>
      {#each METHODS as m (m.value)}
        <div class={['col-start-1 row-start-1 max-h-[280px] overflow-y-auto', method !== m.value && `
          invisible
        `]}>
          {#each lists[m.value] as device (device.id)}
            {@const active = device.id === deviceStore.connectedId}
            <div class='flex min-h-[58px] items-center gap-2.5 px-2'>
              <Icon icon='lucide:keyboard' class='flex-none text-brand' width={18} height={18} />
              <div class='min-w-0 flex-1'>
                <p class='truncate text-[13px] font-medium text-foreground'>{device.label}</p>
                <p class='text-xs text-muted-foreground'>
                  {deviceStore.hasFailed(device.id) ? 'Connection failed' : label(device.kind)}
                </p>
              </div>
              <Button
                variant='brand'
                size='sm'
                disabled={busy || (active && !onback)}
                onclick={() => active ? onback?.() : deviceStore.connect(device)}
              >
                {deviceStore.connecting === device.id ? 'Connecting…' : active ? 'Connected' : 'Connect'}
              </Button>
            </div>
          {:else}
            <div class='
              flex min-h-[64px] items-center justify-center px-3 text-center
              text-xs text-muted-foreground
            '>
              {deviceStore.scanning ? `Looking for ${m.label} keyboards…` : HINTS[m.value]}
            </div>
          {/each}
        </div>
      {/each}
    </div>

    <div class='mt-4 flex flex-wrap items-center justify-between gap-2'>
      {#if onback}
        <Button disabled={busy} onclick={() => deviceStore.disconnect()}>
          {keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}
        </Button>
      {:else}
        <Button disabled={busy} onclick={() => {
          screens.go('keymap')
          keyboardStore.startDemo()
        }}>
          Try a demo keyboard
        </Button>
      {/if}
      {#if canPick}
        <Button variant='brand' disabled={busy} onclick={() => deviceStore.pick(PICKS[method])}>
          {connecting ? 'Connecting…' : found.length ? 'Choose another keyboard…' : 'Choose a keyboard…'}
        </Button>
      {:else if !native}
        <span class='text-xs text-muted-foreground'>This browser has no {label(method)} support.</span>
      {/if}
    </div>
  </div>
</div>
