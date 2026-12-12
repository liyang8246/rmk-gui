<script lang='ts'>
  import type { Fork, KeyAction, ModifierCombination } from '../rynk'
  import Icon from '@iconify/svelte'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import Overlay from '../components/ui/Overlay.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import ToggleChip from '../components/ui/ToggleChip.svelte'
  import { capLegend } from '../lib/legend'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { ALL_LAYERS, emptyFork } from '../stores/keyboard/slots'

  const MODS = [
    ['left_ctrl', 'LCtl'],
    ['left_shift', 'LSft'],
    ['left_alt', 'LAlt'],
    ['left_gui', 'LGui'],
    ['right_ctrl', 'RCtl'],
    ['right_shift', 'RSft'],
    ['right_alt', 'RAlt'],
    ['right_gui', 'RGui'],
  ] as const satisfies readonly (readonly [keyof ModifierCombination, string])[]

  type Field = 'trigger' | 'positive_output' | 'negative_output'

  let picking = $state<{ slot: number, field: Field } | null>(null)
  /// Slot drafted by "New fork": shown as a card so the override is built
  /// in place. Nothing is written until the first edit; deleting a still-blank
  /// draft touches no storage.
  let draft = $state<number | null>(null)

  let conditions = $state<number | null>(null)

  const caps = $derived(keyboardStore.device?.capabilities)
  const forks = $derived(keyboardStore.config?.forks ?? [])
  const layers = $derived(Array.from({ length: Math.min(caps?.num_layers ?? 0, 32) }, (_, layer) => layer))
  /// A slot with no trigger key is free; the firmware always reports the full
  /// array, so a draft claims the first empty one.
  const visible = $derived(forks
    .map((fork, slot) => ({ fork, slot }))
    .filter(e => e.fork.trigger !== 'No' || e.slot === draft))
  const usedCount = $derived(forks.filter(f => f.trigger !== 'No').length)
  const firstFree = $derived(forks.findIndex(f => f.trigger === 'No'))

  const FIELD_TITLES: Record<Field, string> = {
    trigger: 'Trigger key',
    positive_output: 'Matched output',
    negative_output: 'Fallback output',
  }

  const pickSubtitle = $derived(picking ? `Override ${picking.slot}` : '')

  function save(slot: number, fork: Fork) {
    void keyboardStore.setFork(slot, fork).mapErr(e => toast.error(describeKeyboardError(e)))
  }

  function add() {
    if (firstFree >= 0) draft = firstFree
  }

  function remove(slot: number) {
    const fork = forks[slot]
    if (draft === slot) draft = null
    // A draft nothing was written to has nothing to clear on the keyboard.
    const empty = emptyFork()
    if (!fork || JSON.stringify(fork) === JSON.stringify(empty)) return
    const had = fork.trigger !== 'No'
    save(slot, empty)
    if (had) toast.success(`Deleted override ${slot}`)
  }

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    picking = null
    const fork = forks[target.slot]
    if (!fork) return
    if (action === 'Transparent' && target.field !== 'negative_output') {
      toast.warning('Only the fallback can pass the original key through')
      return
    }
    save(target.slot, { ...fork, [target.field]: action })
  }

  function toggleLayer(slot: number, fork: Fork, layer: number) {
    const mask = fork.layers === ALL_LAYERS ? 0 : fork.layers
    // JS bitwise operators return a signed integer, but Rynk expects u32.
    save(slot, { ...fork, layers: (mask ^ (1 << layer)) >>> 0 })
  }

  function toggleMod(slot: number, side: 'match_any' | 'match_none' | 'kept', flag: keyof ModifierCombination) {
    const fork = forks[slot]
    if (!fork) return
    if (side === 'kept') {
      const kept = { ...fork.kept_modifiers, [flag]: !fork.kept_modifiers[flag] }
      save(slot, { ...fork, kept_modifiers: kept })
      return
    }
    const state = fork[side]
    const modifiers = { ...state.modifiers, [flag]: !state.modifiers[flag] }
    save(slot, { ...fork, [side]: { ...state, modifiers } })
  }

  function toggleCaps(slot: number, side: 'match_any' | 'match_none') {
    const fork = forks[slot]
    if (!fork) return
    const state = fork[side]
    const leds = { ...state.leds, caps_lock: !state.leds.caps_lock }
    save(slot, { ...fork, [side]: { ...state, leds } })
  }
</script>

{#snippet keyChip(slot: number, field: Field, action: KeyAction, emphasis: boolean)}
  <KeyChip
    {emphasis}
    label={action === 'No' ? '—' : capLegend(action, caps).main}
    title={FIELD_TITLES[field]}
    onclick={() => (picking = { slot, field })}
  />
{/snippet}

{#snippet modChips(slot: number, side: 'match_any' | 'match_none' | 'kept', mods: ModifierCombination)}
  <span class='inline-flex flex-wrap gap-1'>
    {#each MODS as [flag, label] (flag)}
      <ToggleChip mono pressed={mods[flag]} onclick={() => toggleMod(slot, side, flag)}>
        {label}
      </ToggleChip>
    {/each}
  </span>
{/snippet}

<ScreenScroll title='Fork'>
  {#snippet actions()}
    {#if forks.length > 0}
      <span class='self-center text-xs text-muted-foreground'>
        {usedCount} / {forks.length}
      </span>
      <Button
        variant='brand'
        disabled={firstFree < 0}
        title={firstFree < 0 ? 'Every slot is in use' : undefined}
        onclick={add}
      >
        <Icon icon='lucide:plus' width={15} height={15} />
        New fork
      </Button>
    {/if}
  {/snippet}

  {#if forks.length === 0}
    <EmptyCard>This firmware was built without forks.</EmptyCard>
  {:else}
    {#if visible.length === 0}
      <EmptyCard>No forks yet.</EmptyCard>
    {:else}
      <div class='fork-rule-row rule-head'>
        <span></span><span>Trigger</span><span>When</span><span>If matched</span><span>Otherwise</span><span></span>
      </div>
      {#each visible as { fork, slot } (slot)}
        <div class='fork-rule-row rule-row'>
          <span class='text-xs text-muted-foreground'>#{slot}</span>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>Trigger</span>
            {@render keyChip(slot, 'trigger', fork.trigger, false)}
          </div>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>When</span>
            <Button size='sm' onclick={() => (conditions = slot)}>
              {MODS.filter(([flag]) => fork.match_any.modifiers[flag]).map(([, label]) => label).join(' + ') || 'Any state'}{fork.match_any.leds.caps_lock ? ' · Caps' : ''}
              <Icon icon='lucide:chevron-down' width={12} height={12} />
            </Button>
          </div>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>If matched</span>
            {@render keyChip(slot, 'positive_output', fork.positive_output, true)}
          </div>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>Otherwise</span>
            {@render keyChip(slot, 'negative_output', fork.negative_output, false)}
          </div>
          <IconBtn icon='lucide:trash-2' title='Delete fork {slot}' onclick={() => remove(slot)} />
        </div>
      {/each}
    {/if}
  {/if}

</ScreenScroll>

{#if conditions !== null}
  {@const slot = conditions}
  {@const fork = forks[slot]}
  {#if fork}
    <Overlay title='Fork {slot} conditions' slim onclose={() => (conditions = null)}>
      <div class='flex min-h-0 flex-col gap-3 overflow-y-auto'>
        <FieldRow label='Match any'>
          {@render modChips(slot, 'match_any', fork.match_any.modifiers)}
          <ToggleChip pressed={fork.match_any.leds.caps_lock} onclick={() => toggleCaps(slot, 'match_any')}>Caps Lock</ToggleChip>
        </FieldRow>
        <FieldRow label='Trigger layers'>
          <span class='inline-flex flex-wrap gap-1'>
            <ToggleChip pressed={fork.layers === ALL_LAYERS} onclick={() => save(slot, { ...fork, layers: ALL_LAYERS })}>
              All
            </ToggleChip>
            {#each layers as layer (layer)}
              <ToggleChip
                mono
                pressed={fork.layers !== ALL_LAYERS && (fork.layers & (1 << layer)) !== 0}
                onclick={() => toggleLayer(slot, fork, layer)}
              >
                {layer}
              </ToggleChip>
            {/each}
          </span>
        </FieldRow>
        <FieldRow label='Suppress when'>
          {@render modChips(slot, 'match_none', fork.match_none.modifiers)}
        </FieldRow>
        <FieldRow label='Keep modifiers'>
          {@render modChips(slot, 'kept', fork.kept_modifiers)}
        </FieldRow>
        <FieldRow label='Chainable'>
          <ToggleChip
            pressed={fork.bindable}
            onclick={() => save(slot, { ...fork, bindable: !fork.bindable })}
          >
            {fork.bindable ? 'on' : 'off'}
          </ToggleChip>
        </FieldRow>
      </div>
    </Overlay>
  {/if}
{/if}

{#if picking}
  <Overlay
    title={FIELD_TITLES[picking.field]}
    subtitle={pickSubtitle}
    onclose={() => (picking = null)}
  >
    <KeycodeSelect {caps} binding={forks[picking.slot]?.[picking.field]} onpick={apply} />
  </Overlay>
{/if}
