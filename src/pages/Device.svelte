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
  const locked = $derived(status?.lockStatus.locked ?? true)

  const bluetoothSession = $derived(deviceStore.connectedKind === 'hid' || deviceStore.connectedKind === 'ble')

  type Confirmation = { kind: 'reset' } | { kind: 'pairing' | 'switch' | 'clear', slot: number }
  let confirming = $state<Confirmation | null>(null)

  function reboot() {
    void deviceStore.reboot().match(
      () => toast.info('Rebooting…'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function resetStorage() {
    void keyboardStore.storageReset('Full').match(
      () => toast.info('Reset requested', 'Reconnect to check the default settings.'),
      (error) => {
        if (error.type === 'transport')
          toast.info('Connection ended during reset', 'Reconnect to check the stored settings.')
        else
          toast.error(describeKeyboardError(error))
      },
    )
  }

  function switchProfile(slot: number) {
    void keyboardStore.switchBleProfile(slot).match(
      () => toast.info('Profile switch requested'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function rePairProfile(slot: number) {
    void keyboardStore.disconnectBleProfile(slot).match(
      () => toast.info('Pairing requested'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function clearProfile(slot: number) {
    void keyboardStore.clearBleProfile(slot).match(
      () => toast.info('Bond removal requested'),
      e => toast.error(describeKeyboardError(e)),
    )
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
    <section>
      <h2>Bluetooth profiles</h2>
      {#each profiles.entries() as [slot, profile] (slot)}
        {@const selected = slot === status?.connectionStatus.selected}
        {@const dongle = slot === caps.dongle_profile}
        <div class='device-profile'>
          <div class='profile-name'>
            {dongle ? 'Dongle' : `Profile ${slot}`}
            {#if selected}<span class='active-profile'><Icon icon='rmk:check' width={13} />Active</span>{/if}
            <span class='readout'>{profile.state === 'Inactive' ? (profile.bonded ? 'Paired' : 'Unpaired') : profile.state}</span>
          </div>
          <div class='flex max-w-full flex-wrap items-center gap-2'>
            {#if !selected}
              <Button onclick={() => {
                if (bluetoothSession && caps?.max_connections === 1 && !profile.bonded) confirming = { kind: 'switch', slot }
                else switchProfile(slot)
              }}>Switch</Button>
            {:else if profile.state === 'Connected'}
              <Button disabled={locked} onclick={() => (confirming = { kind: 'pairing', slot })}>Re-pair…</Button>
            {/if}
            <IconBtn
              icon='rmk:trash-2'
              title='Clear profile {slot}'
              disabled={locked}
              onclick={() => (confirming = { kind: 'clear', slot })}
            />
          </div>
        </div>
      {/each}
      <p class='device-helper'>Start pairing on the keyboard.</p>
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
    title='Reset stored settings?'
    confirmLabel='Reset everything'
    onconfirm={resetStorage}
    onclose={() => (confirming = null)}
  >
    Keymap, combos, macros, morse keys and Bluetooth bonds will be replaced by the firmware defaults.
  </ConfirmOverlay>
{:else if confirming?.kind === 'clear'}
  {@const { slot } = confirming}
  <ConfirmOverlay
    title={slot === caps?.dongle_profile ? 'Clear the dongle pairing?' : `Clear pairing for Profile ${slot}?`}
    confirmLabel='Clear pairing'
    onconfirm={() => clearProfile(slot)}
    onclose={() => (confirming = null)}
  >
    The keyboard will forget this pairing and disconnect the profile if it is connected.
    {#if slot !== caps?.dongle_profile}
      To pair the same host again, first forget the keyboard in that host's Bluetooth settings.
    {/if}
  </ConfirmOverlay>
{:else if confirming?.kind === 'pairing'}
  {@const { slot } = confirming}
  {@const dongle = slot === caps?.dongle_profile}
  <ConfirmOverlay
    title={dongle ? 'Re-pair the dongle?' : 'Re-pair this profile?'}
    confirmLabel='Start pairing'
    onconfirm={() => rePairProfile(slot)}
    onclose={() => (confirming = null)}
  >
    {#if dongle}
      The current dongle will disconnect. Put the new RMK dongle into pairing mode.
    {:else}
      The current host will disconnect. Pair from the new host's Bluetooth settings,
      or select this profile on the keyboard to return to the saved pairing before pairing again.
    {/if}
  </ConfirmOverlay>
{:else if confirming?.kind === 'switch'}
  {@const { slot } = confirming}
  {@const dongle = slot === caps?.dongle_profile}
  <ConfirmOverlay
    title={dongle ? 'Switch to an unpaired dongle?' : 'Switch to an unpaired profile?'}
    confirmLabel='Switch profile'
    onconfirm={() => switchProfile(slot)}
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
