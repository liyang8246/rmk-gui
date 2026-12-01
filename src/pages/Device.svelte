<script lang='ts'>
  import Icon from '@iconify/svelte'
  import Button from '../components/ui/Button.svelte'
  import Card from '../components/ui/Card.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import Pill from '../components/ui/Pill.svelte'
  import Row from '../components/ui/Row.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import Unsupported from '../components/ui/Unsupported.svelte'
  import { activeOutput, batteryCells, firmwareVersion, formFactor, outputLabel } from '../lib/device'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const device = $derived(keyboardStore.device)
  const status = $derived(keyboardStore.status)
  const caps = $derived(device?.capabilities)
  const cells = $derived(batteryCells(status))
  const output = $derived(outputLabel(activeOutput(status)))
  const connected = $derived(keyboardStore.connection?.phase === 'connected')
  const profiles = $derived(caps?.ble_enabled ? status?.connectionStatus.ble ?? [] : [])
  const locked = $derived(status?.lockStatus.locked ?? true)

  let confirming = $state<'reset' | null>(null)

  function reboot() {
    void keyboardStore.reboot().match(
      () => toast.info('Rebooting…'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function resetStorage() {
    void keyboardStore.storageReset('Full').match(
      () => toast.success('Storage reset to the firmware defaults'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function switchProfile(slot: number) {
    void keyboardStore.switchBleProfile(slot).match(
      () => toast.info('Profile switch requested'),
      e => toast.error(describeKeyboardError(e)),
    )
  }

  function disconnectProfile(slot: number) {
    void keyboardStore.disconnectBleProfile(slot).match(
      () => toast.info('Disconnect requested'),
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
  <div class='mb-4 grid grid-cols-2 gap-4'>
    <Card>
      <div class='flex items-center gap-3.5'>
        <span
          class={`
            flex h-12 w-[66px] flex-none items-center justify-center rounded-lg
            bg-muted text-muted-foreground
          `}
        >
          <Icon icon='lucide:keyboard' width={26} height={26} />
        </span>
        <div class='flex-1'>
          <div class='text-[15px] font-semibold text-foreground'>
            {keyboardStore.connection?.label}
          </div>
          <div class='text-xs text-muted-foreground'>
            {formFactor(device)}{device?.info.manufacturer ? ` · ${device.info.manufacturer}` : ''}
          </div>
        </div>
        {#if connected}
          <Pill tone='ok' dot>Connected</Pill>
        {:else}
          <Pill tone='muted' dot>Offline</Pill>
        {/if}
      </div>

      <div class='mt-3.5'>
        <!-- Output routing is decided on the keyboard: the protocol reports the
             active transport but has no command to change it. -->
        <Segmented
          items={[
            { value: 'USB', label: 'USB', icon: 'lucide:usb' },
            { value: 'BLE', label: 'Bluetooth', icon: 'lucide:bluetooth' },
          ]}
          value={output}
          fill
          height={36}
          disabled
          onchange={() => {}}
        />
        <p class='mt-2'>
          <Unsupported>
            Switch output from the keyboard with the <b>Out Tgl</b> key
            in the Wireless group.
          </Unsupported>
        </p>
      </div>
    </Card>

    <Card>
      <div class='text-[13.5px] font-semibold text-foreground'>Battery</div>
      {#if cells.length}
        <div class='my-2.5 flex flex-col gap-2'>
          {#each cells as cell, i (cell.label || i)}
            <div class='flex items-center gap-3'>
              {#if cell.label}
                <span class='w-3.5 text-xs font-bold text-muted-foreground'>
                  {cell.label}
                </span>
              {/if}
              <div class='h-2.5 flex-1 overflow-hidden rounded-full bg-muted'>
                <div
                  class={[
                    'h-full rounded-full',
                    (cell.level ?? 0) > 20 ? 'bg-brand' : 'bg-destructive',
                  ]}
                  style:width='{cell.level}%'
                ></div>
              </div>
              <span
                class={`
                  min-w-10 text-right text-[15px] font-extrabold text-foreground
                `}
              >{cell.level}%</span>
            </div>
          {/each}
        </div>
      {:else}
        <p class='my-2.5 text-[13px] text-muted-foreground'>
          This keyboard reports no battery.
        </p>
      {/if}
    </Card>
  </div>

  <Card class='mb-4'>
    <div class='flex items-center gap-4'>
      <div
        class={`
          inline-flex size-12 flex-none items-center justify-center rounded-xl
          bg-brand-tint-strong text-brand-darker
        `}
      >
        <Icon icon='lucide:cpu' width={24} height={24} />
      </div>
      <div class='flex-1'>
        <div class='text-[15px] font-semibold text-foreground'>RMK firmware</div>
        <div class='text-xs text-muted-foreground'>
          Installed {firmwareVersion(device)} · Rynk protocol
          {device?.version.major}.{device?.version.minor}
        </div>
      </div>
    </div>

    <div class='mt-3.5 flex items-center gap-3.5 border-t border-border pt-3.5'>
      <div>
        <div class='text-[13.5px] font-semibold text-foreground'>Restart keyboard</div>
        <div class='text-xs text-muted-foreground'>Ends the session.</div>
      </div>
      <Button class='ml-auto' onclick={reboot}>Restart</Button>
    </div>

    {#if caps?.storage_enabled}
      <div class='
        mt-3.5 flex items-center gap-3.5 border-t border-border pt-3.5
      '>
        <div>
          <div class='text-[13.5px] font-semibold text-foreground'>Reset stored settings</div>
          <div class='text-xs text-muted-foreground'>
            Wipe everything stored on the keyboard, Bluetooth bonds included.
          </div>
        </div>
        <Button class='ml-auto' onclick={() => (confirming = 'reset')}>
          <Icon icon='lucide:trash-2' width={14} height={14} />
          Reset
        </Button>
      </div>
    {/if}
  </Card>

  <Card flush>
    <div class='px-4 pt-4 pb-1 text-[13.5px] font-semibold text-foreground'>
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
      <Row class='border-t border-border'>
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
        <div class='ml-auto flex gap-2'>
          <Button size='sm' disabled={selected} onclick={() => switchProfile(slot)}>
            {selected ? 'Selected' : 'Switch'}
          </Button>
          {#if profile.state === 'Connected'}
            <Button
              size='sm'
              disabled={locked}
              title={locked ? 'Unlock the keyboard to disconnect a profile' : 'Disconnect and keep the bond'}
              onclick={() => disconnectProfile(slot)}
            >
              Disconnect
            </Button>
          {/if}
          <Button
            size='sm'
            disabled={locked}
            title={locked ? 'Unlock the keyboard to clear a bond' : 'Forget this bond'}
            onclick={() => clearProfile(slot)}
          >
            <Icon icon='lucide:trash-2' width={14} height={14} />
            Clear
          </Button>
        </div>
      </Row>
    {/each}
  </Card>
</ScreenScroll>

{#if confirming === 'reset'}
  <ConfirmOverlay
    title='Reset stored settings?'
    confirmLabel='Reset everything'
    onconfirm={resetStorage}
    onclose={() => (confirming = null)}
  >
    Wipes the keymap, combos, macros, morse keys, and Bluetooth bonds, and
    restores the firmware defaults. This cannot be undone.
  </ConfirmOverlay>
{/if}
