<script lang='ts'>
  import type { Combo, KeyAction } from '../rynk'
  import BehaviorTimingField from '../components/BehaviorTimingField.svelte'
  import PickerOverlay from '../components/PickerOverlay.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import NewRule from '../components/ui/NewRule.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import Select from '../components/ui/Select.svelte'
  import { sameTrigger } from '../lib/action-eq'
  import { ruleLegend } from '../lib/legend'
  import { RuleDraft } from '../lib/rule-draft.svelte'
  import { emptyComboSlot, ruleSlots } from '../lib/rule-slots'
  import { toast } from '../lib/toast.svelte'
  import { keyboardStore } from '../stores'

  const EMPTY: Combo = { actions: [], output: 'No', layer: undefined }
  const TABS = [
    { value: 'combos', label: 'Combos' },
    { value: 'timing', label: 'Timing' },
  ] as const

  /// Which chip the picker overlay is currently filling.
  type Target
    = | { slot: number, kind: 'output' }
      | { slot: number, kind: 'trigger', at: number }
      | { slot: number, kind: 'add' }

  let tab = $state<'combos' | 'timing'>('combos')
  let picking = $state<Target | null>(null)
  const draft = new RuleDraft<Combo>(EMPTY, (slot, value) => keyboardStore.setCombo(slot, value))

  const caps = $derived(keyboardStore.device?.capabilities)
  const behavior = $derived(keyboardStore.config?.behavior)
  const saved = $derived(keyboardStore.config?.combos ?? [])
  const combos = $derived(draft.overlay(saved))
  const rules = $derived(ruleSlots(saved, draft.slot, emptyComboSlot))
  const maxKeys = $derived(caps?.max_combo_keys ?? 0)
  const hasTiming = $derived(combos.length > 0 && !!behavior)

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
  }

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    const combo = combos[target.slot]
    if (!combo) return
    if (target.kind !== 'output' && combo.actions.some((a, i) => (target.kind === 'add' || i !== target.at) && sameTrigger(a, action))) {
      toast.warning('Choose a different trigger key')
      return false
    }
    if (target.kind === 'output') {
      if (action === 'Transparent') {
        toast.warning('A combo cannot fall through to another layer')
        return false
      }
      draft.edit(target.slot, { ...combo, output: action })
    }
    else if (target.kind === 'add') {
      draft.edit(target.slot, { ...combo, actions: [...combo.actions, action] })
    }
    else {
      const actions = combo.actions.slice()
      actions[target.at] = action
      draft.edit(target.slot, { ...combo, actions })
    }
  }

  function dropKey(slot: number, at: number) {
    const combo = combos[slot]
    if (!combo) return
    if (combo.actions.length <= 2 && draft.slot !== slot) {
      if (draft.slot !== null) {
        toast.warning('Save or discard the current draft first')
        return
      }
      draft.slot = slot
    }
    draft.edit(slot, { ...combo, actions: combo.actions.filter((_, i) => i !== at) })
  }

  function setLayer(slot: number, value: string) {
    const combo = combos[slot]
    if (!combo) return
    draft.edit(slot, { ...combo, layer: value === 'any' ? undefined : Number(value) })
  }
</script>

{#snippet tabs()}
  <Segmented variant='capsule' items={TABS} value={tab} label='Combos sections' onchange={next => (tab = next)} />
{/snippet}

<ScreenScroll
  title='Combos'
  count={tab === 'combos' && combos.length ? `${rules.used} / ${combos.length}` : undefined}
  heading={hasTiming ? tabs : undefined}
>
  {#snippet actions()}
    {#if tab === 'combos' && combos.length > 0}
      {#if draft.value}
        <Button variant='brand' disabled={draft.saving || !draft.value.actions.length} onclick={() => draft.create()}>Save combo</Button>
      {:else}
        <NewRule label='New combo' firstFree={rules.firstFree} bind:draft={draft.slot} />
      {/if}
    {/if}
  {/snippet}

  {#if tab === 'timing' && hasTiming}
    <section class='timing-section'>
      <BehaviorTimingField field='combo_timeout_ms' label='Combo term' />
    </section>
  {:else if combos.length === 0}
    <EmptyCard>This keyboard doesn’t support combos.</EmptyCard>
  {:else if rules.visible.length === 0}
    <EmptyCard>No combos yet.</EmptyCard>
  {:else}
    <div class='combo-rule-row rule-head'>
      <span>Rule</span><span>Press together</span><span></span><span>Output</span><span>Active on</span><span></span><span></span>
    </div>
    {#each rules.visible as { slot } (slot)}
      {@const combo = combos[slot]!}
      <div class='combo-rule-row rule-row' inert={draft.saving && draft.slot === slot} data-draft={draft.slot === slot || undefined} data-editing={picking?.slot === slot || undefined}>
        <span class='rule-id'>#{slot}{#if draft.slot === slot}<small>Draft</small>{/if}</span>
        <div>
          <span class='
            mb-1 block text-xs text-muted-foreground
            sm:hidden
          '>Trigger</span>
          <div class='combo-terms' data-picker-origin={(picking?.slot === slot && picking.kind === 'add' && !combo.actions.length) || undefined}>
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
            label='Combo layer'
            onchange={v => setLayer(slot, v)}
          />
        </div>
        <div class='combo-add' data-picker-origin={(picking?.slot === slot && picking.kind === 'add') || undefined}>
          {#if combo.actions.length && combo.actions.length < maxKeys}
            <IconBtn icon='rmk:circle-plus' title='Add a trigger key' size={30} onclick={() => (picking = { slot, kind: 'add' })} />
          {/if}
        </div>
        <IconBtn icon='rmk:trash-2' size={30} title={draft.slot === slot ? 'Discard draft' : `Delete combo ${slot}`} onclick={() => draft.remove(slot, EMPTY, `Deleted combo ${slot}`)} />
      </div>
    {/each}
  {/if}
</ScreenScroll>

{#if picking}
  <PickerOverlay
    {caps}
    target={picking}
    trigger={picking.kind !== 'output'}
    title={pickTitle}
    subtitle='Combo {picking.slot}'
    binding={selectedBinding}
    onpick={apply}
    onremove={picking.kind === 'trigger' ? removeTrigger : undefined}
    onclose={() => (picking = null)}
  />
{/if}
