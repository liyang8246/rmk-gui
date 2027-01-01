<script lang='ts'>
  import type { Release } from '../lib/ota/package'
  import type { OtaTransport, Progress } from '../lib/ota/update'
  import { isTauri } from '@tauri-apps/api/core'
  import FirmwarePublisher from '../components/FirmwarePublisher.svelte'
  import Button from '../components/ui/Button.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import { canRequestBle, requestBle } from '../lib/ota/bluetooth'
  import { parsePackage } from '../lib/ota/package'
  import { upgrade } from '../lib/ota/update'
  import { macTitlebar } from '../lib/titlebar'
  import { discover, requestHidDevice, requestUsbDevice } from '../rynk'
  import { deviceStore } from '../stores'

  let picker: HTMLInputElement
  let release = $state.raw<Release>()
  let progress = $state.raw<Progress>()
  let needsAccess = $state(false)
  let error = $state('')
  let elapsed = $state('')
  let updated = $state(false)
  let stopping = $state(false)
  let job: AbortController
  const busy = $derived(deviceStore.firmwareBusy)
  const session = $derived(deviceStore.firmware?.transport)
  const web = !isTauri()
  const phase = $derived(progress?.stage)
  const done = $derived(phase === 'complete' && !error)
  const role = $derived(progress?.role ? `Peripheral ${progress.role}` : 'Main keyboard')
  const grant = $derived(phase === 'unlock' || phase === 'release' || phase === 'authorize')
  const canStop = $derived(grant || phase === 'checking' || phase === 'sending')
  const heading = $derived.by(() => {
    if (error) return 'Update stopped'
    if (needsAccess) return 'Allow keyboard access'
    if (done) return updated ? 'Update complete' : 'Already up to date'
    if (stopping) return 'Stopping…'
    if (grant) return phase === 'release' ? 'Release the keys' : phase === 'authorize' ? 'Confirm the update' : 'Unlock your keyboard'
    if (phase === 'verifying') return `Verifying · ${role}`
    if (phase === 'reconnecting') return `Reconnecting · ${role}`
    if (phase === 'sending') return `Updating · ${role}`
    return release ? 'Checking your keyboard…' : 'Checking the signature…'
  })

  async function pickTransport(kind: 'ble' | 'hid' | 'usb', name: string) {
    if (kind === 'ble') return requestBle(name)
    const handle = kind === 'usb' ? await requestUsbDevice() : await requestHidDevice()
    const selected = (await discover()).find(d => d.handle === handle)
    if (!selected) throw new Error('Keyboard unavailable. Connect it and try again.')
    return selected
  }

  async function run(file?: File, kind?: 'ble' | 'hid' | 'usb') {
    if (busy) return
    deviceStore.firmwareBusy = true
    needsAccess = false
    error = ''
    progress = undefined
    stopping = updated = false
    job = new AbortController()
    const start = performance.now()
    try {
      if (file) {
        release = undefined
        release = await parsePackage(new Uint8Array(await file.arrayBuffer()))
      }
      if (!release) return
      let transport: OtaTransport | undefined = kind ? await pickTransport(kind, release.name) : session
      if (web && !transport) {
        const matches = (await discover()).filter(d => d.label === release?.name)
        if (matches.length !== 1) {
          needsAccess = true
          return
        }
        transport = matches[0]
      }
      await upgrade(release, (p) => {
        progress = p
        if (p.stage === 'sending') updated = true
      }, { transport, signal: job.signal })
      elapsed = ((performance.now() - start) / 1000).toFixed(1)
    }
    catch (e) {
      if (job.signal.aborted) error = 'Update canceled.'
      else if (e instanceof DOMException && e.name === 'NotSupportedError')
        error = 'This browser cannot verify Ed25519 signatures. Use a current browser or RMK GUI app.'
      else error = e instanceof Error ? e.message : String(e)
    }
    finally {
      deviceStore.firmwareBusy = false
    }
  }
</script>

<svelte:window onkeydowncapture={(event) => {
  if (busy && grant && event.key !== 'Tab') event.preventDefault()
}} />

<div class='connect-shell desktop-shell' data-tauri-drag-region={macTitlebar}>
  <section class='connect-page desktop-pane' data-tauri-drag-region={macTitlebar}>
    <div data-firmware>
      <button type='button' class='desktop-hover connect-quiet' disabled={busy} onclick={() => deviceStore.closeFirmware()}>
        <Icon icon='rmk:chevron-right' width={14} class='rotate-180' />
        Keyboards
      </button>
      <h1>Firmware update</h1>
      <input
        hidden
        type='file'
        accept='.rmkpack'
        {@attach (node) => { picker = node }}
        onchange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void run(file)
        }}
      />
      <div data-target>
        <Icon icon='rmk:keyboard' width={26} class='shrink-0 text-brand' />
        <div class='min-w-0 flex-1'>
          <strong class='block'>{release?.name || session?.label || 'Choose a signed release'}</strong>
          <p>{release ? release.roles.length === 1 ? 'Single keyboard' : `Split keyboard · ${release.roles.length} parts` : 'One .rmkpack file covers all parts.'}</p>
        </div>
        {#if !busy}
          <Button variant={error && release ? 'outline' : 'brand'} onclick={() => picker.click()}>
            {release ? 'Choose another' : 'Choose file…'}
          </Button>
        {/if}
      </div>
      {#if !busy && !error && !done && !needsAccess}
        <p>Connect one matching keyboard. For a split keyboard, wake both halves.</p>
      {:else}
        <div aria-live='polite' aria-atomic='true'>
          <h2>{heading}</h2>
          {#if error}
            <p role='alert'>{error}</p>
            {#if release && updated}<p>Reconnect and retry the same package. Completed parts are skipped.</p>{/if}
          {:else if needsAccess}
            <p>{canRequestBle() || deviceStore.browserTransports.length
              ? 'Select your keyboard in the browser to continue.'
              : 'Use a browser with USB, HID or Bluetooth support, or open RMK GUI on your desktop.'}</p>
          {:else if done}
            <p>All parts verified and locked in {elapsed} s. You can now disconnect.</p>
          {:else if grant}
            <p>
              {#if phase === 'unlock'}Hold these keys on the main keyboard.
              {:else if phase === 'release'}Release the main keyboard’s unlock keys.
              {:else}Hold these keys again until the transfer starts.
              {/if}
            </p>
            <div class='my-3 flex flex-wrap items-center gap-2'>
              {#each progress?.keys ?? [] as [row, col] (`${row}-${col}`)}
                <kbd>R{row} C{col}</kbd>
              {/each}
              {#if phase === 'authorize' && progress?.role}
                <span>+ {role}</span><kbd>R0 C0</kbd>
              {/if}
            </div>
            <p>Rows and columns start at zero.</p>
          {:else if phase === 'sending' && progress?.total}
            <p>{progress.sent ? 'Release the keys.' : 'Keep holding until the first block is accepted.'} Keep the keyboard powered.</p>
          {:else}
            <p>Keep the keyboard powered and this window open.</p>
          {/if}
        </div>
        {#if busy && phase === 'sending' && progress?.total}
          <div class='flex items-center gap-3'>
            <progress class='min-w-0 grow' aria-label={role} max={progress.total} value={progress.sent ?? 0}></progress>
            <span class='tabular-nums'>{progress.delta ? 'Delta' : 'Full'} · {Math.floor(100 * (progress.sent ?? 0) / progress.total)}%</span>
          </div>
        {/if}
        {#if !busy && release && (error || needsAccess)}
          <div class='flex flex-wrap gap-2'>
            {#if error}<Button variant='brand' onclick={() => run()}>Retry</Button>{/if}
            {#if web}
              {#if canRequestBle()}<Button onclick={() => run(undefined, 'ble')}>Choose Bluetooth</Button>{/if}
              {#if deviceStore.browserTransports.includes('usb')}<Button onclick={() => run(undefined, 'usb')}>Choose USB</Button>{/if}
              {#if deviceStore.browserTransports.includes('hid')}<Button onclick={() => run(undefined, 'hid')}>Choose HID</Button>{/if}
            {/if}
          </div>
        {:else if busy && canStop}
          <div>
            <Button disabled={stopping} onclick={() => {
              stopping = true
              job.abort()
            }}>Cancel</Button>
          </div>
        {/if}
      {/if}
      {#if !busy}
        <FirmwarePublisher />
      {/if}
    </div>
  </section>
</div>

<style>
  [data-firmware] {
    width: min(100%, 524px);
    min-width: 0;
    margin-top: max(22px, 40vh - 188px);
    padding-bottom: 32px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    color: var(--text-ink);
    overflow-wrap: anywhere;
  }

  h1 { font-size: 22px; font-weight: 600; letter-spacing: -0.025em; }
  h2, strong { font-size: 14px; font-weight: 550; }
  [data-firmware] > button { justify-self: start; }
  p { color: var(--label-ink); line-height: 1.5; }
  h2 + p { margin-block: 4px; }
  p[role=alert] { color: hsl(var(--destructive)); }
  [data-target] {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
    border: 1px solid var(--panel-edge);
    border-radius: var(--frame-radius);
    padding: 16px;
    background: var(--white-face);
    box-shadow: var(--white-lift);
  }
  [data-target] p { font-size: 12px; }
  kbd { padding: 4px 8px; border-radius: 6px; background: var(--white-face); box-shadow: var(--white-edge), var(--white-lift); }
  progress { height: 7px; accent-color: var(--accent-line); }
  @media (max-width: 460px) {
    [data-firmware] { margin-top: 6px; gap: 12px; }
    [data-target] { padding: 12px; gap: 10px; }
    [data-target] > :global(button) { width: 100%; }
  }
</style>
