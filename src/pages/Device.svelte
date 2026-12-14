<script lang='ts'>
  import Icon from '@iconify/svelte'
  import LayoutProjection from '../components/LayoutProjection.svelte'
  import Button from '../components/ui/Button.svelte'
  import Card from '../components/ui/Card.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import Pill from '../components/ui/Pill.svelte'
  import Row from '../components/ui/Row.svelte'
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
  <div class='
    mb-6 grid grid-cols-1 gap-5
    sm:grid-cols-2
  '>
    <section>
      <div class='mb-4 flex items-center gap-3'>
        {#if variant}
          <LayoutProjection {variant} class='h-10 w-22 flex-none text-brand' />
        {/if}
        <div class='min-w-0'>
          <h2 class='text-sm font-medium wrap-anywhere'>{keyboardStore.connection?.label}</h2>
          <p class='text-xs text-muted-foreground'>{formFactor(device)}</p>
        </div>
      </div>
      <FieldRow label='Keyboard output'>{output}</FieldRow>
      <FieldRow label='RMK firmware'>{firmwareVersion(device)}</FieldRow>
      <FieldRow label='Rynk protocol'>{device?.version.major}.{device?.version.minor}</FieldRow>
    </section>

    <section>
      <h2 class='mb-3 text-sm font-medium'>Battery</h2>
      {#each cells as cell, i (cell.label || i)}
        <FieldRow label={cell.label || 'Keyboard'}>
          <div class='h-1.5 w-24 overflow-hidden rounded-full bg-muted'>
            <div
              class={['h-full rounded-full', (cell.level ?? 0) > 20
                ? 'bg-brand'
                : `bg-destructive`]}
              style:width='{cell.level}%'
            ></div>
          </div>
          <span class='min-w-10 text-right tabular-nums'>{cell.level}%</span>
        </FieldRow>
      {:else}
        <p class='text-xs text-muted-foreground'>Unavailable</p>
      {/each}
    </section>
  </div>

  <section class='mb-6'>
    <h2 class='mb-2 text-sm font-medium'>Keyboard commands</h2>
    <FieldRow label='Restart keyboard'><Button onclick={reboot}>Restart</Button></FieldRow>
    {#if caps?.storage_enabled}
      <FieldRow label='Reset stored settings'>
        <Button onclick={() => (confirming = { kind: 'reset' })}>
          <Icon icon='lucide:trash-2' width={14} height={14} />
          Reset
        </Button>
      </FieldRow>
    {/if}
  </section>

  <Card flush>
    <div class='mb-2 text-sm font-medium text-foreground'>
      Bluetooth profiles
    </div>
    {#if !caps?.ble_enabled}
      <p class='px-4 pb-2.5 text-xs text-muted-foreground'>This firmware was built without Bluetooth.</p>
    {:else if caps.max_connections > 1}
      <p class='px-4 pb-2.5 text-xs text-muted-foreground'>
        Up to {caps.max_connections} simultaneous Bluetooth connections.
      </p>
    {/if}

    {#each profiles.entries() as [slot, profile] (slot)}
      {@const selected = slot === status?.connectionStatus.selected}
      {@const dongle = slot === caps?.dongle_profile}
      <Row class='flex-wrap gap-y-2 border-t border-border'>
        <span
          class={[
            `
              inline-flex size-[30px] flex-none items-center justify-center
              rounded-lg text-xs font-extrabold
            `,
            selected
              ? 'bg-brand-fill text-brand-fill-fg'
              : `bg-muted text-muted-foreground`,
          ]}
        >
          {#if dongle}
            <Icon icon='lucide:radio' width={15} height={15} />
          {:else}
            {slot}
          {/if}
        </span>
        <span class='text-[13.5px] font-semibold text-foreground'>
          {dongle ? 'Dongle' : `Profile ${slot}`}
        </span>
        <Pill tone={profile.state === 'Connected' ? 'ok' : 'muted'}>
          {profile.state === 'Inactive' ? (profile.bonded ? 'Paired' : 'Unpaired') : profile.state}
        </Pill>
        <div class='ml-auto flex max-w-full flex-wrap justify-end gap-2'>
          <Button
            size='sm'
            disabled={selected}
            onclick={() => {
              if (bluetoothSession && caps?.max_connections === 1 && !profile.bonded) confirming = { kind: 'switch', slot }
              else switchProfile(slot)
            }}
          >
            {selected ? 'Selected' : 'Switch'}
          </Button>
          {#if selected && profile.state === 'Connected'}
            <Button
              size='sm'
              disabled={locked}
              title={locked ? 'Unlock the keyboard to re-pair this profile' : undefined}
              onclick={() => (confirming = { kind: 'pairing', slot })}
            >
              Re-pair…
            </Button>
          {/if}
          <Button
            size='sm'
            disabled={locked}
            title={locked ? 'Unlock the keyboard to clear a bond' : 'Forget this bond'}
            onclick={() => (confirming = { kind: 'clear', slot })}
          >
            <Icon icon='lucide:trash-2' width={14} height={14} />
            Clear
          </Button>
        </div>
      </Row>
    {/each}
  </Card>
</ScreenScroll>

{#if confirming?.kind === 'reset'}
  <ConfirmOverlay
    title='Reset stored settings?'
    confirmLabel='Reset everything'
    onconfirm={resetStorage}
    onclose={() => (confirming = null)}
  >
    Wipes the keymap, combos, macros, morse keys, and Bluetooth bonds, and
    restores the firmware defaults before restarting the keyboard. This cannot be undone.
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
  <ConfirmOverlay
    title='Re-pair this profile?'
    confirmLabel='Start pairing'
    onconfirm={() => rePairProfile(slot)}
    onclose={() => (confirming = null)}
  >
    The current host will disconnect. Pair from the new host's Bluetooth settings,
    or select this profile on the keyboard to return to the saved pairing before pairing again.
  </ConfirmOverlay>
{:else if confirming?.kind === 'switch'}
  {@const { slot } = confirming}
  <ConfirmOverlay
    title='Switch to an unpaired profile?'
    confirmLabel='Switch profile'
    onconfirm={() => switchProfile(slot)}
    onclose={() => (confirming = null)}
  >
    This closes the current Bluetooth connection. To continue, pair the new
    profile in your system settings or connect the keyboard over USB.
  </ConfirmOverlay>
{/if}
