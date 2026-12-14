<script lang='ts'>
  import type { Combo, KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import Overlay from '../components/ui/Overlay.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import { pickerBindingLabel, ruleLegend } from '../lib/legend'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const EMPTY: Combo = { actions: [], output: 'No', layer: undefined }

  /// Which chip the picker overlay is currently filling.
  type Target
    = | { slot: number, kind: 'output' }
      | { slot: number, kind: 'trigger', at: number }
      | { slot: number, kind: 'add' }

  let picking = $state<Target | null>(null)
  /// Slot drafted by "New combo": shown as a card so the combo is built in
  /// place. Nothing is written until the first edit; deleting a still-blank
  /// draft touches no storage.
  let draft = $state<number | null>(null)

  const caps = $derived(keyboardStore.device?.capabilities)
  const combos = $derived(keyboardStore.config?.combos ?? [])
  /// A slot with no trigger keys is free; the firmware always reports the full
  /// array, so a draft claims the first empty one.
  const visible = $derived(combos
    .map((combo, slot) => ({ combo, slot }))
    .filter(e => e.combo.actions.length > 0 || e.slot === draft))
  const usedCount = $derived(combos.filter(c => c.actions.length > 0).length)
  const firstFree = $derived(combos.findIndex(c => c.actions.length === 0))
  const maxKeys = $derived(caps?.max_combo_keys ?? 0)

  const selectedBinding = $derived.by(() => {
    if (!picking) return undefined
    const combo = combos[picking.slot]
    return picking.kind === 'output' ? combo?.output : picking.kind === 'trigger' ? combo?.actions[picking.at] : undefined
  })

  const pickTitle = $derived.by(() => {
    if (picking?.kind === 'trigger') return `Change trigger ${picking.at + 1}`
    return picking?.kind === 'add' ? 'Add trigger key' : 'Change output'
  })

  function removeTrigger() {
    if (picking?.kind === 'trigger') dropKey(picking.slot, picking.at)
    picking = null
  }

  function save(slot: number, combo: Combo) {
    void keyboardStore.setCombo(slot, combo).mapErr(e => toast.error(describeKeyboardError(e)))
  }

  function add() {
    if (firstFree >= 0) draft = firstFree
  }

  function remove(slot: number) {
    const combo = combos[slot]
    if (draft === slot) draft = null
    // A draft nothing was written to has nothing to clear on the keyboard.
    if (!combo || JSON.stringify(combo) === JSON.stringify(EMPTY)) return
    const had = combo.actions.length > 0
    save(slot, { ...EMPTY })
    if (had) toast.success(`Deleted combo ${slot}`)
  }

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    const combo = combos[target.slot]
    if (!combo) return
    if (target.kind === 'output') {
      save(target.slot, { ...combo, output: action })
    }
    else if (target.kind === 'add') {
      save(target.slot, { ...combo, actions: [...combo.actions, action] })
    }
    else {
      const actions = combo.actions.slice()
      actions[target.at] = action
      save(target.slot, { ...combo, actions })
    }
    picking = null
  }

  function dropKey(slot: number, at: number) {
    const combo = combos[slot]
    if (!combo) return
    save(slot, { ...combo, actions: combo.actions.filter((_, i) => i !== at) })
  }

  function setLayer(slot: number, value: string) {
    const combo = combos[slot]
    if (!combo) return
    save(slot, { ...combo, layer: value === 'any' ? undefined : Number(value) })
  }
</script>

<ScreenScroll title='Combos' count={combos.length ? `${usedCount} / ${combos.length}` : undefined}>
  {#snippet actions()}
    {#if combos.length > 0}
      <Button variant='brand' disabled={firstFree < 0} onclick={add}>
        <Icon icon='rmk:plus' width={15} height={15} />
        New combo
      </Button>
    {/if}
  {/snippet}

  {#if combos.length === 0}
    <EmptyCard>This firmware was built without combos.</EmptyCard>
  {:else if visible.length === 0}
    <EmptyCard>No combos yet.</EmptyCard>
  {:else}
    <div class='combo-rule-row rule-head'>
      <span>Rule</span><span>Press together</span><span></span><span>Output</span><span>Active on</span><span></span><span></span>
    </div>
    {#each visible as { combo, slot } (slot)}
      <div class='combo-rule-row rule-row' data-editing={picking?.slot === slot || undefined}>
        <span class='rule-id'>#{slot}{#if combo.actions.length < 2 || combo.output === 'No'}<small>Draft</small>{/if}</span>
        <div>
          <span class='
            mb-1 block text-xs text-muted-foreground
            sm:hidden
          '>Trigger</span>
          <div class='combo-terms'>
            {#each combo.actions as action, at (at)}
              {#if at}<span aria-hidden='true'>+</span>{/if}
              <KeyChip
                {...ruleLegend(action, caps)}
                selected={picking?.slot === slot && picking.kind === 'trigger' && picking.at === at}
                title='Change trigger key {at + 1}'
                onclick={() => (picking = { slot, kind: 'trigger', at })}
                onremove={() => dropKey(slot, at)}
                removeTitle='Remove trigger key {at + 1}'
              />
            {/each}
            {#if !combo.actions.length}
              <Button onclick={() => (picking = { slot, kind: 'add' })}>
                <Icon icon='rmk:plus' width={15} />Choose first key
              </Button>
            {/if}
          </div>
        </div>
        <Icon icon='rmk:arrow-right' class='text-muted-foreground' width={18} height={18} />
        <div>
          <span class='
            mb-1 block text-xs text-muted-foreground
            sm:hidden
          '>Output</span>
          <KeyChip
            emphasis
            minimum={96}
            selected={picking?.slot === slot && picking.kind === 'output'}
            {...ruleLegend(combo.output, caps)}
            title='Change the output key'
            onclick={() => (picking = { slot, kind: 'output' })}
          />
        </div>
        <div>
          <span class='
            mb-1 block text-xs text-muted-foreground
            sm:hidden
          '>Layer</span>
          <Select
            items={[
              { value: 'any', label: 'All layers' },
              ...Array.from({ length: caps?.num_layers ?? 0 }, (_, l) => ({ value: String(l), label: `Layer ${l}` })),
            ]}
            value={combo.layer === undefined ? 'any' : String(combo.layer)}
            scope
            label='Combo layer'
            onchange={v => setLayer(slot, v)}
          />
        </div>
        <div class='combo-add'>
          {#if combo.actions.length && combo.actions.length < maxKeys}
            <IconBtn icon='rmk:circle-plus' title='Add a trigger key' size={30} onclick={() => (picking = { slot, kind: 'add' })} />
          {/if}
        </div>
        <IconBtn icon='rmk:trash-2' size={30} title='Delete combo {slot}' onclick={() => remove(slot)} />
      </div>
    {/each}
    {#if keyboardStore.config?.behavior}
      <div class='combo-term'>
        <Icon icon='rmk:clock-3' width={15} /><span>Combo term</span><b>{keyboardStore.config.behavior.combo_timeout_ms} ms</b>
      </div>
    {/if}
  {/if}
</ScreenScroll>

{#if picking}
  <Overlay
    title={pickTitle}
    subtitle='Combo {picking.slot}'
    current={selectedBinding ? pickerBindingLabel(selectedBinding, caps) : undefined}
    onremove={picking.kind === 'trigger' ? removeTrigger : undefined}
    onclose={() => (picking = null)}
  >
    <KeycodeSelect {caps} binding={selectedBinding} onpick={apply} />
  </Overlay>
{/if}
