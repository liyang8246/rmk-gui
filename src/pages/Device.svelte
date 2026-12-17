<script lang='ts'>
  import Icon from '@iconify/svelte'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import { activeOutput, batteryCells, firmwareVersion, formFactor, outputLabel } from '../lib/device'
  import { renderVariants } from '../lib/layout'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, deviceStore, keyboardStore } from '../stores'

  const device = $derived(keyboardStore.device)
  const status = $derived(keyboardStore.status)
  const caps = $derived(device?.capabilities)
  const cells = $derived(batteryCells(status))
  const output = $derived(outputLabel(activeOutput(status)))
  const variant = $derived.by(() => {
    const variants = renderVariants(device?.layout, caps)
    return variants[device?.layout.default_variant ?? 0] ?? variants[0]
  })
  const layoutName = $derived(formFactor(device))
  const profiles = $derived(caps?.ble_enabled ? status?.connectionStatus.ble ?? [] : [])
  const selectedSlot = $derived(status?.connectionStatus.selected)
  const activeProfile = $derived(selectedSlot === undefined ? undefined : profiles[selectedSlot])
  const locked = $derived(status?.lockStatus.locked ?? true)

  const bluetoothSession = $derived(deviceStore.connectedKind === 'hid' || deviceStore.connectedKind === 'ble')

  type ProfileChange = { kind: 'pairing' | 'switch' | 'clear', slot: number }
  const progress = { pairing: 'Starting pairing…', switch: 'Switching…', clear: 'Clearing…' }
  let confirming = $state<{ kind: 'reset' } | ProfileChange | null>(null)
  let pending = $state<(ProfileChange & { queued: boolean }) | null>(null)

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

<ScreenScroll title='Device'>
  {#snippet actions()}
    <Button onclick={() => deviceStore.disconnect()}>{keyboardStore.isDemo ? 'Exit demo' : 'Disconnect'}</Button>
  {/snippet}
  <div class='device-info'>
    <section>
      <div class='device-identity'>
        {#if variant}
          <LayoutProjection {variant} class='h-6 w-[38px] flex-none text-brand' />
        {/if}
        <div class='min-w-0'>
          <h2>{keyboardStore.connection?.label}</h2>
          <p>{caps?.is_split ? 'Split keyboard' : layoutName === 'default' ? 'Keyboard' : layoutName}</p>
        </div>
        {#if !keyboardStore.isDemo}
          <span class='device-connected'><Icon icon='rmk:check' width={13} />Connected</span>
        {/if}
      </div>
      <FieldRow label='Output'>
        <span class='readout'>
          {#if output !== '—'}<Icon icon={output === 'USB' ? 'rmk:usb' : 'rmk:bluetooth'} width={15} />{/if}
          {output}
        </span>
      </FieldRow>
    </section>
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
      {:else}
        <p class='readout'>Unavailable</p>
      {/each}
    </section>
  </div>
  {#if caps?.ble_enabled}
    <section {@attach watchProfile}>
      <h2>Bluetooth profiles</h2>
      {#each profiles.entries() as [slot, profile] (slot)}
        {@const selected = slot === selectedSlot}
        {@const dongle = slot === caps.dongle_profile}
        <div class='device-profile'>
          <div class='profile-name' aria-live='polite'>
            {dongle ? 'Dongle' : `Profile ${slot}`}
            {#if selected}<span class='active-profile'><Icon icon='rmk:check' width={13} />Active</span>{/if}
            <span class='readout'>
              {#if pending?.slot === slot && !confirmed}
                {progress[pending.kind]}
              {:else if profile.state === 'Advertising'}
                {profile.bonded ? 'Reconnecting…' : 'Ready to pair'}
              {:else}
                {profile.state === 'Connected' ? 'Connected' : profile.bonded ? 'Paired' : 'Unpaired'}
              {/if}
            </span>
          </div>
          <div class='flex max-w-full flex-wrap items-center gap-2'>
            {#if !selected}
              <Button disabled={!!pending} onclick={() => {
                if (bluetoothSession && caps?.max_connections === 1 && !profile.bonded) confirming = { kind: 'switch', slot }
                else void changeProfile('switch', slot)
              }}>Switch</Button>
            {:else if profile.state === 'Connected'}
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

{#if confirming?.kind === 'reset'}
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
