<script lang='ts'>
  import type { KeyboardBackup } from '../lib/backup'
  import Icon from '@iconify/svelte'
  import BehaviorTimingField from '../components/BehaviorTimingField.svelte'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import { parseBackup } from '../lib/backup'
  import { activeOutput, batteryCells, firmwareVersion, formFactor, outputLabel } from '../lib/device'
  import { renderVariants } from '../lib/layout'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, deviceStore, keyboardStore } from '../stores'

  const device = $derived(keyboardStore.device)
  const status = $derived(keyboardStore.status)
  const caps = $derived(device?.capabilities)
  const behavior = $derived(keyboardStore.config?.behavior)
  const cells = $derived(batteryCells(status))
  const output = $derived(outputLabel(activeOutput(status)))
  const variant = $derived.by(() => {
    const variants = renderVariants(device?.layout, caps)
    return variants[device?.layout.default_variant ?? 0] ?? variants[0]
  })
  const layoutName = $derived(formFactor(device))
  const identityDetail = $derived.by(() => {
    if (caps?.is_split) return 'Split keyboard'
    if (!layoutName || layoutName === 'default' || layoutName === keyboardStore.connection?.label) return ''
    return layoutName
  })
  const profiles = $derived(caps?.ble_enabled ? status?.connectionStatus.ble ?? [] : [])
  const selectedSlot = $derived(status?.connectionStatus.selected)
  const activeProfile = $derived(selectedSlot === undefined ? undefined : profiles[selectedSlot])
  const locked = $derived(status?.lockStatus.locked ?? true)

  const bluetoothSession = $derived(deviceStore.connectedKind === 'hid' || deviceStore.connectedKind === 'ble')

  type ProfileChange = { kind: 'pairing' | 'switch' | 'clear', slot: number }
  const progress = { pairing: 'Starting pairing…', switch: 'Switching…', clear: 'Clearing…' }
  let confirming = $state<{ kind: 'reset' } | ProfileChange | null>(null)
  let pending = $state<(ProfileChange & { queued: boolean }) | null>(null)
  let fileInput: HTMLInputElement | undefined
  let pendingBackup = $state.raw<{ fileName: string, backup: KeyboardBackup, notes: string[] } | null>(null)

  function exportConfig() {
    const currentDevice = keyboardStore.device
    const config = keyboardStore.config
    if (!currentDevice || !config) return
    const payload = {
      device: { info: currentDevice.info, capabilities: currentDevice.capabilities, layout: currentDevice.layout },
      config,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `${currentDevice.info.product_name.trim() || 'keyboard'}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${a.download}`)
  }

  async function readBackup(file: File) {
    try {
      const backup = parseBackup(await file.text())
      const preview = keyboardStore.previewImport(backup)
      if (preview.isErr()) {
        toast.error('Cannot restore backup', preview.error)
        return
      }
      pendingBackup = { fileName: file.name, backup, notes: preview.value }
    }
    catch (e) {
      toast.error('Could not read the backup', e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'Invalid keyboard backup file.')
    }
  }

  function applyImport() {
    const backup = pendingBackup?.backup
    pendingBackup = null
    if (!backup) return
    toast.info('Restoring backup…')
    void keyboardStore.importConfig(backup).match(
      notes => notes.length ? toast.info('Backup restored with adjustments', notes.join(' ')) : toast.success('Backup restored'),
      e => toast.error('Restore failed', describeKeyboardError(e)),
    )
  }

  const confirmed = $derived.by(() => {
    if (!pending) return false
    const profile = profiles[pending.slot]
    if (pending.kind === 'switch') return selectedSlot === pending.slot
    if (pending.kind === 'pairing') return profile?.state === 'Advertising' && !profile.bonded
    return profile?.bonded === false
  })

  function reboot() {
    void deviceStore.reboot().match(
      () => toast.info('Rebooting…'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function resetStorage() {
    void keyboardStore.storageReset('Full').match(
      () => toast.info('Restarting keyboard…', 'Reconnect to check the default settings.'),
      (error) => {
        if (error.type === 'transport')
          toast.info('Connection ended during reset', 'Reconnect to check the stored settings.')
        else
          toast.error(describeKeyboardError(error))
      },
    )
  }

  async function changeProfile(kind: ProfileChange['kind'], slot: number) {
    if (pending) return
    pending = { kind, slot, queued: false }
    const result = await (kind === 'switch'
      ? keyboardStore.switchBleProfile(slot)
      : kind === 'pairing'
      ? keyboardStore.disconnectBleProfile(slot)
      : keyboardStore.clearBleProfile(slot))
    if (result.isOk()) {
      pending.queued = true
      return
    }
    pending = null
    if (result.error.type !== 'transport') toast.error(describeKeyboardError(result.error))
  }

  function watchProfile() {
    if (!pending?.queued) return
    if (confirmed) {
      pending = null
      return
    }
    const timer = setTimeout(() => {
      pending = null
      toast.warning('Change unconfirmed. Reconnect to check the Bluetooth profile.')
    }, 5000)
    return () => clearTimeout(timer)
  }
</script>

<ScreenScroll title='Keyboard' narrow>
  {#snippet actions()}
    <Button onclick={() => deviceStore.disconnect()}>{keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}</Button>
  {/snippet}
  <div class='kb-identity-bar'>
    {#if variant}
      <LayoutProjection {variant} class='h-6 w-[38px] flex-none text-brand' />
    {/if}
    <div class='min-w-0'>
      <h2>{keyboardStore.connection?.label}</h2>
      {#if identityDetail}<p>{identityDetail}</p>{/if}
    </div>
    {#if output !== '—'}
      <div class='kb-status-meta'>
        <span class='readout'>
          <Icon icon={output === 'USB' ? 'rmk:usb' : 'rmk:bluetooth'} width={14} />
          {output}
        </span>
      </div>
    {/if}
  </div>
  {#if cells.length > 0}
    <section>
      <h2>Battery</h2>
      {#each cells as cell, i (cell.label || i)}
        <div class='battery-row'>
          <span>{cell.label === 'L' ? 'Left' : cell.label === 'R' ? 'Right' : cell.label || 'Keyboard'}</span>
          <div class='h-1.5 overflow-hidden rounded-full bg-muted'>
            <div
              class={['h-full rounded-full', (cell.level ?? 0) > 20
                ? 'bg-brand'
                : `bg-destructive`]}
              style:width='{cell.level}%'
            ></div>
          </div>
          <span>{cell.level}%</span>
        </div>
      {/each}
    </section>
  {/if}
  {#if caps?.ble_enabled}
    <section {@attach watchProfile}>
      <h2>Bluetooth profiles</h2>
      {#each profiles.entries() as [slot, profile] (slot)}
        {@const selected = slot === selectedSlot}
        {@const dongle = slot === caps.dongle_profile}
        {@const label = dongle ? 'Dongle' : `Profile ${slot}`}
        <div class='device-profile'>
          {#if selected}
            <div class='profile-name' aria-live='polite'>
              <span>{label}</span>
              {#if pending?.slot === slot && !confirmed}
                <span class='readout'>{progress[pending.kind]}</span>
              {:else if profile.state === 'Connected'}
                <span class='active-profile'><Icon icon='rmk:check' width={13} />Connected</span>
              {:else if profile.state === 'Advertising'}
                <span class='active-profile'><Icon icon='rmk:check' width={13} />Active</span>
                <span class='status-exception status-exception-info'>
                  {profile.bonded ? 'Reconnecting…' : 'Ready to pair'}
                </span>
              {:else}
                <span class='active-profile'><Icon icon='rmk:check' width={13} />Active</span>
                <span class='readout'>{profile.bonded ? 'Paired' : 'Unpaired'}</span>
              {/if}
            </div>
          {:else}
            <button
              type='button'
              class='desktop-hover device-profile-trigger'
              disabled={!!pending}
              onclick={() => {
                if (bluetoothSession && caps?.max_connections === 1 && !profile.bonded) confirming = { kind: 'switch', slot }
                else void changeProfile('switch', slot)
              }}
            >
              <span class='profile-name' aria-live='polite'>
                <span>{label}</span>
                <span class='readout'>
                  {#if pending?.slot === slot && !confirmed}
                    {progress[pending.kind]}
                  {:else}
                    {profile.bonded ? 'Paired' : 'Unpaired'}
                  {/if}
                </span>
              </span>
              <span class='device-profile-switch' aria-hidden='true'>
                Switch
                <Icon icon='rmk:chevron-right' width={13} />
              </span>
            </button>
          {/if}
          <div class='flex flex-none items-center gap-2'>
            {#if selected && profile.state === 'Connected'}
              <Button disabled={locked || !!pending} onclick={() => (confirming = { kind: 'pairing', slot })}>Re-pair…</Button>
            {/if}
            <IconBtn
              icon='rmk:trash-2'
              title='Clear profile {slot}'
              disabled={locked || !!pending}
              onclick={() => (confirming = { kind: 'clear', slot })}
            />
          </div>
        </div>
      {/each}
      {#if activeProfile?.state === 'Advertising' && !activeProfile.bonded}
        <p class='device-helper'>
          {selectedSlot === caps.dongle_profile ? 'Put your RMK dongle into pairing mode.' : 'Pair the keyboard in your system’s Bluetooth settings.'}
        </p>
      {/if}
    </section>
  {/if}
  {#if behavior}
    <section>
      <h2>Timing</h2>
      <BehaviorTimingField field='tap_interval_ms' label='Tap interval' />
      <BehaviorTimingField field='tap_capslock_interval_ms' label='Caps Lock tap interval' />
      <BehaviorTimingField field='oneshot_timeout_ms' label='One-shot timeout' />
    </section>
  {/if}
  <section>
    <h2>Backup</h2>
    <FieldRow label='Configuration'>
      <input
        class='hidden'
        type='file'
        accept='.json,application/json'
        {@attach (node) => { fileInput = node }}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void readBackup(file)
        }}
      />
      <Button disabled={!keyboardStore.config || keyboardStore.isDemo} onclick={() => fileInput?.click()}>
        Import
      </Button>
      <Button disabled={!keyboardStore.config} onclick={exportConfig}>
        Export
      </Button>
    </FieldRow>
  </section>
  <section>
    <h2>Firmware</h2>
    <FieldRow label='Installed'>
      <span class='readout'>RMK {firmwareVersion(device).replace(/^v/, '')} · Rynk {device?.version.major}.{device?.version.minor}</span>
    </FieldRow>
    {#if !keyboardStore.isDemo}
      <FieldRow label='Restart keyboard'><Button onclick={reboot}>Restart</Button></FieldRow>
      {#if caps?.storage_enabled}
        <FieldRow label='Reset stored settings'>
          <Button onclick={() => (confirming = { kind: 'reset' })}>Reset</Button>
        </FieldRow>
      {/if}
    {/if}
  </section>
</ScreenScroll>

{#if pendingBackup && keyboardStore.device}
  <ConfirmOverlay
    destructive
    title='Restore backup?'
    confirmLabel='Restore backup'
    onconfirm={applyImport}
    onclose={() => (pendingBackup = null)}
  >
    <div class='backup-file'><Icon icon='lucide:folder-open' width={17} /><b>{pendingBackup.fileName}</b></div>
    This backup will replace your keymap, rules, macros and timing settings.
    {#if pendingBackup.notes.length}
      <ul class='mt-2 max-h-[30vh] list-disc space-y-1 overflow-y-auto pl-5'>
        {#each pendingBackup.notes as note (note)}
          <li>{note}</li>
        {/each}
      </ul>
    {/if}
  </ConfirmOverlay>
{:else if confirming?.kind === 'reset'}
  <ConfirmOverlay
    destructive
    title='Reset stored settings?'
    confirmLabel='Reset everything'
    onconfirm={resetStorage}
    onclose={() => (confirming = null)}
  >
    This restores the default keymap, rules and macros. It also clears all Bluetooth pairings.
  </ConfirmOverlay>
{:else if confirming?.kind === 'clear'}
  {@const { slot } = confirming}
  <ConfirmOverlay
    destructive
    title={slot === caps?.dongle_profile ? 'Clear the dongle pairing?' : `Clear pairing for Profile ${slot}?`}
    confirmLabel='Clear pairing'
    onconfirm={() => changeProfile('clear', slot)}
    onclose={() => (confirming = null)}
  >
    The keyboard will forget this pairing. Any active connection on this profile will close.
    {#if slot !== caps?.dongle_profile}
      To pair again, first forget the keyboard in your Bluetooth settings.
    {/if}
  </ConfirmOverlay>
{:else if confirming?.kind === 'pairing'}
  {@const { slot } = confirming}
  {@const dongle = slot === caps?.dongle_profile}
  <ConfirmOverlay
    title={dongle ? 'Re-pair the dongle?' : 'Re-pair this profile?'}
    confirmLabel='Start pairing'
    onconfirm={() => changeProfile('pairing', slot)}
    onclose={() => (confirming = null)}
  >
    {#if dongle}
      The current dongle will disconnect. Put the new RMK dongle into pairing mode.
    {:else}
      The current device will disconnect. Pair the keyboard in the new device’s Bluetooth settings.
      To cancel, select this profile again on the keyboard before pairing.
    {/if}
  </ConfirmOverlay>
{:else if confirming?.kind === 'switch'}
  {@const { slot } = confirming}
  {@const dongle = slot === caps?.dongle_profile}
  <ConfirmOverlay
    title={dongle ? 'Switch to an unpaired dongle?' : 'Switch to an unpaired profile?'}
    confirmLabel='Switch profile'
    onconfirm={() => changeProfile('switch', slot)}
    onclose={() => (confirming = null)}
  >
    This closes the current Bluetooth connection.
    {#if dongle}
      Put your RMK dongle into pairing mode, or connect the keyboard over USB.
    {:else}
      To continue, pair the new profile in your system settings or connect the keyboard over USB.
    {/if}
  </ConfirmOverlay>
{/if}
