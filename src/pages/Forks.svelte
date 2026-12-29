<script lang='ts'>
  import type { Fork, KeyAction, ModifierCombination } from '../rynk'
  import ModifierChips from '../components/ModifierChips.svelte'
  import PickerOverlay from '../components/PickerOverlay.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import NewRule from '../components/ui/NewRule.svelte'
  import Overlay from '../components/ui/Overlay.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import ToggleChip from '../components/ui/ToggleChip.svelte'
  import { MOD_FLAGS } from '../lib/keycode'
  import { ruleLegend } from '../lib/legend'
  import { RuleDraft } from '../lib/rule-draft.svelte'
  import { emptyForkSlot, ruleSlots } from '../lib/rule-slots'
  import { toast } from '../lib/toast.svelte'
  import { keyboardStore } from '../stores'
  import { ALL_LAYERS, emptyFork } from '../stores/keyboard/slots'

  type Field = 'trigger' | 'positive_output' | 'negative_output'

  let picking = $state<{ slot: number, field: Field } | null>(null)
  const draft = new RuleDraft<Fork>({ ...emptyFork(), negative_output: 'Transparent' }, (slot, value) => keyboardStore.setFork(slot, value))
  let layerMenuOpen = $state(false)
  let layerTriggerEl: HTMLButtonElement | undefined

  function attachLayerTrigger(node: HTMLButtonElement) {
    layerTriggerEl = node
    return () => {
      if (layerTriggerEl === node) layerTriggerEl = undefined
    }
  }

  let conditions = $state.raw<{ slot: number, origin: HTMLElement, suppress: boolean, keep: boolean } | null>(null)

  function names(state: Fork['match_any']) {
    const labels: string[] = MOD_FLAGS.filter(([flag]) => state.modifiers[flag]).map(([, , label]) => label)
    if (state.leds.caps_lock) labels.push('Caps Lock')
    if (state.leds.num_lock) labels.push('Num Lock')
    if (state.leds.scroll_lock) labels.push('Scroll Lock')
    if (state.leds.compose) labels.push('Compose')
    if (state.leds.kana) labels.push('Kana')
    for (const [name, on] of Object.entries(state.mouse)) {
      if (on) labels.push(`Mouse ${name.slice(6)}`)
    }
    return labels
  }

  function openConditions(slot: number, fork: Fork, origin: HTMLElement) {
    picking = null
    layerMenuOpen = false
    conditions = { slot, origin, suppress: names(fork.match_none).length > 0, keep: Object.values(fork.kept_modifiers).some(Boolean) }
  }

  function placeLayerMenu(node: HTMLDivElement) {
    document.body.appendChild(node)
    const position = () => {
      if (!layerTriggerEl) return
      const rect = layerTriggerEl.getBoundingClientRect()
      const pad = 20
      const offset = 7
      node.style.position = 'fixed'
      const width = node.offsetWidth
      const left = Math.max(pad, Math.min(rect.right - width, window.innerWidth - width - pad))
      const top = Math.min(rect.bottom + offset, window.innerHeight - node.offsetHeight - pad)
      node.style.left = `${Math.round(left)}px`
      node.style.top = `${Math.round(Math.max(pad, top))}px`
    }
    position()
    const buttons = [...node.querySelectorAll('button')]
    buttons.find(button => button.getAttribute('aria-pressed') === 'true')?.focus()
    if (!node.contains(document.activeElement)) buttons[0]?.focus()
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && (node.contains(target) || layerTriggerEl?.contains(target))) return
      layerMenuOpen = false
    }
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        event.preventDefault()
        event.stopPropagation()
        const index = buttons.findIndex(button => button === document.activeElement)
        buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus()
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        layerMenuOpen = false
        layerTriggerEl?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeydown, true)
    window.addEventListener('resize', position)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeydown, true)
      window.removeEventListener('resize', position)
      node.remove()
    }
  }

  const caps = $derived(keyboardStore.device?.capabilities)
  const saved = $derived(keyboardStore.config?.forks ?? [])
  const forks = $derived(draft.overlay(saved))
  const layers = $derived(Array.from({ length: Math.min(caps?.num_layers ?? 0, 32) }, (_, layer) => layer))
  const rules = $derived(ruleSlots(saved, draft.slot, emptyForkSlot))

  const FIELD_TITLES: Record<Field, string> = {
    trigger: 'Trigger',
    positive_output: 'Matched output',
    negative_output: 'Otherwise',
  }

  const pickSubtitle = $derived(picking ? `Fork ${picking.slot}` : '')

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    const fork = forks[target.slot]
    if (!fork) return
    if (action === 'Transparent' && target.field !== 'negative_output') {
      toast.warning('Only the fallback can pass the original key through')
      return false
    }
    draft.edit(target.slot, { ...fork, [target.field]: action })
  }

  function toggleLayer(slot: number, fork: Fork, layer: number) {
    const mask = fork.layers === ALL_LAYERS ? 0 : fork.layers
    // JS bitwise operators return a signed integer, but Rynk expects u32.
    draft.edit(slot, { ...fork, layers: (mask ^ (1 << layer)) >>> 0 })
  }

  function toggleMod(slot: number, side: 'match_any' | 'match_none' | 'kept', flag: keyof ModifierCombination) {
    const fork = forks[slot]
    if (!fork) return
    if (side === 'kept') {
      const kept = { ...fork.kept_modifiers, [flag]: !fork.kept_modifiers[flag] }
      draft.edit(slot, { ...fork, kept_modifiers: kept })
      return
    }
    const state = fork[side]
    const modifiers = { ...state.modifiers, [flag]: !state.modifiers[flag] }
    draft.edit(slot, { ...fork, [side]: { ...state, modifiers } })
  }

  function toggleCaps(slot: number, side: 'match_any' | 'match_none') {
    const fork = forks[slot]
    if (!fork) return
    const state = fork[side]
    const leds = { ...state.leds, caps_lock: !state.leds.caps_lock }
    draft.edit(slot, { ...fork, [side]: { ...state, leds } })
  }
</script>

{#snippet keyChip(slot: number, field: Field, action: KeyAction, emphasis: boolean)}
  <KeyChip
    {emphasis}
    {...ruleLegend(action, caps)}
    selected={picking?.slot === slot && picking.field === field}
    title={FIELD_TITLES[field]}
    onclick={() => {
      conditions = null
      picking = { slot, field }
    }}
  />
{/snippet}

<ScreenScroll title='Fork' count={forks.length ? `${rules.used} / ${forks.length}` : undefined}>
  {#snippet actions()}
    {#if forks.length > 0}
      {#if draft.value}
        <Button variant='brand' disabled={draft.saving || draft.value.trigger === 'No'} onclick={() => draft.create()}>Save fork</Button>
      {:else}
        <NewRule label='New fork' firstFree={rules.firstFree} bind:draft={draft.slot} />
      {/if}
    {/if}
  {/snippet}

  {#if forks.length === 0}
    <EmptyCard>This keyboard doesn’t support forks.</EmptyCard>
  {:else}
    {#if rules.visible.length === 0}
      <EmptyCard>No forks yet.</EmptyCard>
    {:else}
      <div class='fork-rule-row rule-head'>
        <span>Rule</span><span>Trigger</span><span></span><span>Conditions</span><span></span><span>If matched</span><span></span><span>Otherwise</span><span></span>
      </div>
      {#each rules.visible as { slot, fresh } (slot)}
        {@const fork = forks[slot]!}
        {@const match = names(fork.match_any)}
        {@const suppressed = names(fork.match_none)}
        <div class='fork-rule-row rule-row' inert={draft.saving && draft.slot === slot} data-draft={fresh || undefined} data-editing={picking?.slot === slot || undefined}>
          <span class='rule-id'>#{slot}{#if fresh}<small>Draft</small>{/if}</span>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>Trigger</span>
            {@render keyChip(slot, 'trigger', fork.trigger, false)}
          </div>
          <span class='fork-op' aria-hidden='true'>+</span>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>When</span>
            <button
              type='button' class='desktop-hover condition-select'
              aria-haspopup='dialog' aria-expanded={conditions?.slot === slot}
              onclick={event => openConditions(slot, fork, event.currentTarget)}
            >
              <span>
                <span class='sr-only'>Condition for fork {slot} </span>
                {#if !fork.layers}No active layers
                {:else if !match.length}Never matches
                {:else}{match.join(' or ')}{#if suppressed.length} except {suppressed.join(' or ')}{/if}
                {/if}
              </span>
              <Icon icon='rmk:chevron-down' width={13} height={13} />
            </button>
          </div>
          <Icon icon='rmk:arrow-right' class='fork-op' width={16} height={16} />
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>If matched</span>
            {@render keyChip(slot, 'positive_output', fork.positive_output, true)}
          </div>
          <span class='fork-op' aria-hidden='true'>/</span>
          <div>
            <span class='
              mb-1 block text-xs text-muted-foreground
              sm:hidden
            '>Otherwise</span>
            {@render keyChip(slot, 'negative_output', fork.negative_output, true)}
          </div>
          <IconBtn icon='rmk:trash-2' title='Delete fork {slot}' onclick={() => draft.remove(slot, emptyFork(), `Deleted fork ${slot}`)} />
        </div>
      {/each}
    {/if}
  {/if}

</ScreenScroll>

{#if conditions !== null}
  {@const slot = conditions.slot}
  {@const fork = forks[slot]}
  {#if fork}
    <Overlay
      title='Fork {slot} conditions'
      slim
      origin={conditions.origin}
      onclose={() => {
        layerMenuOpen = false
        conditions = null
      }}
    >
      {#snippet tools()}
        <button
          type='button'
          class='
            desktop-hover desktop-action layer-options-trigger desktop-icon
          '
          aria-label='Trigger layers'
          aria-expanded={layerMenuOpen}
          data-state={layerMenuOpen ? 'open' : 'closed'}
          data-filtered={fork.layers !== ALL_LAYERS || undefined}
          onclick={() => (layerMenuOpen = !layerMenuOpen)}
          {@attach attachLayerTrigger}
        >
          <Icon icon='lucide:layers' width={15} />
        </button>
        {#if layerMenuOpen}
          <div class='select-menu layer-options' role='dialog' aria-label='Trigger layers' {@attach placeLayerMenu}>
            <h3>Trigger layers</h3>
            <div class='layer-options-grid'>
              <ToggleChip pressed={fork.layers === ALL_LAYERS} onclick={() => draft.edit(slot, { ...fork, layers: ALL_LAYERS })}>
                All
              </ToggleChip>
              {#each layers as layer (layer)}
                <ToggleChip
                  pressed={fork.layers !== ALL_LAYERS && (fork.layers & (1 << layer)) !== 0}
                  onclick={() => toggleLayer(slot, fork, layer)}
                >
                  {layer}
                </ToggleChip>
              {/each}
            </div>
          </div>
        {/if}
      {/snippet}
      <div class='condition-form'>
        <FieldRow label='Match any'>
          <ModifierChips mods={fork.match_any.modifiers} ontoggle={flag => toggleMod(slot, 'match_any', flag)} />
          <ToggleChip pressed={fork.match_any.leds.caps_lock} onclick={() => toggleCaps(slot, 'match_any')}>Caps Lock</ToggleChip>
        </FieldRow>
        <details class='profile-advanced' open={conditions.suppress}>
          <summary><Icon icon='rmk:chevron-right' width={13} />Suppress when</summary>
          <div class='settings-value'>
            <ModifierChips mods={fork.match_none.modifiers} ontoggle={flag => toggleMod(slot, 'match_none', flag)} />
            <ToggleChip pressed={fork.match_none.leds.caps_lock} onclick={() => toggleCaps(slot, 'match_none')}>Caps Lock</ToggleChip>
          </div>
        </details>
        <details class='profile-advanced' open={conditions.keep}>
          <summary><Icon icon='rmk:chevron-right' width={13} />Keep modifiers</summary>
          <div class='settings-value'>
            <ModifierChips mods={fork.kept_modifiers} ontoggle={flag => toggleMod(slot, 'kept', flag)} />
          </div>
        </details>
        <button
          type='button'
          class='desktop-hover settings-row settings-switch-row'
          role='switch'
          aria-checked={fork.bindable}
          onclick={() => draft.edit(slot, { ...fork, bindable: !fork.bindable })}
        >
          <span>Chainable</span>
          <span class='desktop-switch' aria-hidden='true'></span>
        </button>
      </div>
    </Overlay>
  {/if}
{/if}

{#if picking}
  <PickerOverlay
    {caps}
    target={picking}
    trigger={picking.field === 'trigger'}
    title={FIELD_TITLES[picking.field]}
    subtitle={pickSubtitle}
    binding={forks[picking.slot]?.[picking.field]}
    onpick={apply}
    onclose={() => (picking = null)}
  />
{/if}
