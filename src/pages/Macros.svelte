<script lang='ts'>
  import type { MacroStep, StepKind } from '../lib/macro-editor'
  import type { KeyAction } from '../rynk'
  import { tick } from 'svelte'
  import { flip } from 'svelte/animate'
  import { prefersReducedMotion } from 'svelte/motion'
  import PickerOverlay from '../components/PickerOverlay.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import NewRule from '../components/ui/NewRule.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import SlotCard from '../components/ui/SlotCard.svelte'
  import { asAction } from '../lib/keycatalog'
  import { ruleLegend } from '../lib/legend'
  import { fromSteps, MACRO_TEXT_HINT, MAX_DELAY_MS, moveStep, stepKeys, toSteps } from '../lib/macro-editor'
  import { ruleSlots } from '../lib/rule-slots'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const STEP_KINDS = [
    { kind: 'tap', label: 'Tap' },
    { kind: 'press', label: 'Press' },
    { kind: 'release', label: 'Release' },
    { kind: 'text', label: 'Type text' },
    { kind: 'delay', label: 'Delay' },
    { kind: 'pause', label: 'Wait for release' },
  ] as const satisfies readonly { kind: StepKind, label: string }[]

  let picking = $state<{ slot: number, at: number, append?: 'tap' | 'press' | 'release' } | null>(null)
  const textDrafts = $derived(screens.macroText)
  let dragging = $state<{ slot: number, from: number } | null>(null)
  let dropAt = $state<number | null>(null)

  const caps = $derived(keyboardStore.device?.capabilities)
  const macros = $derived(keyboardStore.config?.macros ?? [])
  const demo = $derived(keyboardStore.isDemo)
  const space = $derived(demo ? macros.length : caps?.max_macros ? caps.macro_space_size : 0)
  const slots = $derived(macros.map(toSteps))
  const rules = $derived(ruleSlots(slots, screens.macroSlot, steps => !steps.length, slot => !!textDrafts[slot]))
  const used = $derived(demo ? rules.used : keyboardStore.macroBytes)
  const locked = $derived(!caps?.macros_writable)
  const full = $derived(!demo && used >= space)

  function update(slot: number, steps: MacroStep[]) {
    return keyboardStore.setMacro(slot, fromSteps(steps)).orTee(e => toast.error(describeKeyboardError(e)))
  }

  function remove(slot: number) {
    const steps = slots[slot]
    if (screens.macroSlot === slot) screens.macroSlot = null
    delete textDrafts[slot]
    if (!steps || steps.length === 0) return
    void update(slot, []).andTee(() => toast.success(`Deleted macro ${slot}`))
  }

  function addStep(slot: number, kind: StepKind) {
    if (kind === 'text') {
      textDrafts[slot] = { value: '', saving: false }
      return
    }
    const steps = slots[slot] ?? []
    if (kind === 'tap' || kind === 'press' || kind === 'release') {
      picking = { slot, at: steps.length, append: kind }
      return
    }
    update(slot, [...steps, kind === 'delay' ? { kind, ms: 100 } : { kind }])
  }

  async function appendText(slot: number) {
    const pending = textDrafts[slot]
    if (!pending?.value || pending.saving) return
    pending.saving = true
    const steps = slots[slot] ?? []
    const result = await update(slot, [...steps, { kind: 'text', value: pending.value }])
    pending.saving = false
    if (result.isOk() && textDrafts[slot] === pending) delete textDrafts[slot]
  }

  function replaceStep(slot: number, at: number, step: MacroStep) {
    return update(slot, (slots[slot] ?? []).map((s, i) => (i === at ? step : s)))
  }

  function changeDelay(slot: number, at: number, input: HTMLInputElement, saved: number) {
    const ms = input.valueAsNumber
    if (!input.validity.valid || Number.isNaN(ms)) {
      input.value = String(saved)
      return
    }
    void replaceStep(slot, at, { kind: 'delay', ms }).orTee(() => {
      input.value = String(saved)
    })
  }

  function changeText(slot: number, at: number, input: HTMLInputElement) {
    if (!input.validity.valid) return
    const value = input.value
    void replaceStep(slot, at, { kind: 'text', value }).orTee(() => {
      const saved = slots[slot]?.[at]
      if (saved?.kind === 'text' && input.value === value) input.value = saved.value
    })
  }

  function removeStep(slot: number, at: number) {
    update(slot, (slots[slot] ?? []).filter((_, i) => i !== at))
  }

  function reorder(slot: number, from: number, to: number): boolean {
    const steps = slots[slot] ?? []
    if (to === from || to === from + 1 || to < 0 || to > steps.length) return false
    update(slot, moveStep(steps, from, to))
    return true
  }

  function nudge(e: KeyboardEvent, slot: number, from: number) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const up = e.key === 'ArrowUp'
    const list = (e.currentTarget as HTMLElement).closest('[role="list"]')
    if (!reorder(slot, from, up ? from - 1 : from + 2)) return
    // Moving a focused node in the DOM blurs it.
    void tick().then(() => list?.querySelectorAll<HTMLElement>('[data-handle]')[up ? from - 1 : from + 1]?.focus())
  }

  function lineAt(slot: number, at: number): boolean {
    return dragging?.slot === slot && dropAt === at && at !== dragging.from && at !== dragging.from + 1
  }

  function startDrag(e: DragEvent, slot: number, from: number) {
    const row = (e.currentTarget as HTMLElement).closest('[data-step]')
    if (!e.dataTransfer || !row) return
    e.dataTransfer.effectAllowed = 'move'
    // Firefox refuses to start a drag that carries no data.
    e.dataTransfer.setData('text/plain', '')
    e.dataTransfer.setDragImage(row, 16, row.clientHeight / 2)
    dragging = { slot, from }
  }

  function dragOver(e: DragEvent, slot: number, at: number) {
    if (dragging?.slot !== slot) return
    e.preventDefault()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    dropAt = e.clientY < rect.top + rect.height / 2 ? at : at + 1
  }

  function drop(e: DragEvent, slot: number) {
    if (dragging?.slot !== slot) return
    e.preventDefault()
    if (dropAt !== null) reorder(slot, dragging.from, dropAt)
    endDrag()
  }

  function endDrag() {
    dragging = null
    dropAt = null
  }

  function pickKey(pick: KeyAction) {
    const target = picking
    const action = asAction(pick)
    if (!target || action === null || (typeof action === 'object' && 'TriggerMacro' in action)) return
    if (target.append) {
      update(target.slot, [...(slots[target.slot] ?? []), { kind: target.append, action }])
      return
    }
    const step = slots[target.slot]?.[target.at]
    if (step && 'action' in step) replaceStep(target.slot, target.at, { ...step, action })
  }

</script>

<ScreenScroll title='Macros' count={space ? `${used} / ${space} ${demo ? 'slots' : 'bytes'}` : undefined}>
  {#snippet actions()}
    {#if space > 0}
      {#if caps?.ble_enabled && !locked && (full || rules.firstFree < 0)}
        <IconBtn icon='rmk:refresh-cw' title='Refresh macros' onclick={() => void keyboardStore.refreshMacros().mapErr(e => toast.error(describeKeyboardError(e)))} />
      {/if}
      <NewRule
        label='New macro'
        firstFree={rules.firstFree}
        disabled={locked || full}
        title={locked ? 'Macros are read-only on this keyboard' : full ? 'Macro memory is full' : undefined}
        bind:draft={screens.macroSlot}
      />
    {/if}
  {/snippet}

  {#if space === 0}
    <EmptyCard>This keyboard doesn’t support macros.</EmptyCard>
  {:else}
    {#if locked}
      <p class='mb-3 text-sm text-muted-foreground'>Macros are read-only on this keyboard.</p>
    {/if}

    <div class='rule-list'>
      {#each rules.visible as entry (entry.slot)}
        {@const steps = entry.item}
        {@const textDraft = textDrafts[entry.slot]}
        {@const keys = stepKeys(steps)}
        <SlotCard
          label='Macro {entry.slot}'
          fresh={entry.fresh}
          deleteTitle='Delete macro'
          deleteDisabled={locked}
          ondelete={() => remove(entry.slot)}
        >
          {#if steps.length > 0}
            <div
              class='flex flex-col'
              role='list'
              ondragover={(e) => {
                if (dragging?.slot === entry.slot) e.preventDefault()
              }}
              ondrop={e => drop(e, entry.slot)}
              ondragleave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dropAt = null
              }}
            >
              {#each steps as step, i (keys[i])}
                <div
                  class={[
                    `
                      relative flex rule-row flex-wrap items-center gap-2.5 pr-1
                      sm:flex-nowrap
                    `,
                    dragging?.slot === entry.slot && dragging.from === i && `
                      opacity-45
                    `,
                  ]}
                  role='listitem'
                  data-step
                  data-editing={(picking?.slot === entry.slot && picking.at === i) || undefined}
                  animate:flip={{ duration: prefersReducedMotion.current ? 0 : 150 }}
                  ondragover={e => dragOver(e, entry.slot, i)}
                >
                  {#if lineAt(entry.slot, i) || (i === steps.length - 1 && lineAt(entry.slot, steps.length))}
                    <span
                      class={[
                        `
                          pointer-events-none absolute inset-x-0 h-0.5
                          rounded-full bg-brand
                        `,
                        lineAt(entry.slot, i) ? '-top-1' : '-bottom-1',
                      ]}
                    ></span>
                  {/if}
                  <button
                    class='
                      inline-flex h-7 w-5 flex-none cursor-grab items-center
                      justify-center rounded-sm text-muted-foreground
                      active:cursor-grabbing
                      hover:enabled:text-foreground
                      disabled:cursor-default disabled:opacity-45
                    '
                    type='button'
                    data-handle
                    aria-label='Move step {i + 1}'
                    disabled={locked || steps.length < 2}
                    draggable={!locked && steps.length > 1}
                    ondragstart={e => startDrag(e, entry.slot, i)}
                    ondragend={endDrag}
                    onkeydown={e => nudge(e, entry.slot, i)}
                  >
                    <Icon icon='rmk:grip-vertical' width={14} height={14} />
                  </button>
                  <span class='w-4.5 text-right text-xs text-muted-foreground'>{i + 1}</span>
                  <span class='macro-step-kind'>
                    {step.kind === 'control' ? 'Character' : STEP_KINDS.find(k => k.kind === step.kind)?.label}
                  </span>

                  {#if step.kind === 'text'}
                    <div class='macro-text-field'>
                      <input
                        class='macro-text'
                        aria-label='Text for step {i + 1}'
                        aria-errormessage='macro-error-{entry.slot}-{i}'
                        pattern='[\x00-\x7f]*'
                        disabled={locked}
                        value={step.value}
                        onchange={e => changeText(entry.slot, i, e.currentTarget)}
                      />
                      <span id='macro-error-{entry.slot}-{i}' role='alert'>Not saved. {MACRO_TEXT_HINT}</span>
                    </div>
                  {:else if step.kind === 'control'}
                    <span>{step.code === 10 ? 'Enter' : step.code === 9 ? 'Tab' : `ASCII ${step.code}`}</span>
                  {:else if step.kind === 'delay'}
                    <input class='desktop-number'
                           type='number'
                           min='0'
                           max={MAX_DELAY_MS}
                           aria-label='Delay for step {i + 1}'
                           disabled={locked}
                           value={step.ms}
                           onchange={e => changeDelay(entry.slot, i, e.currentTarget, step.ms)}
                    />
                    <span class='text-xs text-muted-foreground'>ms</span>
                  {:else if step.kind !== 'pause'}
                    <KeyChip
                      {...ruleLegend({ Single: step.action }, caps)}
                      selected={picking?.slot === entry.slot && picking.at === i}
                      title='Change the key for step {i + 1}'
                      disabled={locked}
                      onclick={() => (picking = { slot: entry.slot, at: i })}
                    />
                  {/if}

                  <span class='flex-1'></span>
                  <IconBtn
                    icon='rmk:x'
                    title='Remove step {i + 1}'
                    size={28}
                    disabled={locked}
                    onclick={() => removeStep(entry.slot, i)}
                  />
                </div>
              {/each}
            </div>
          {:else}
            <p class='py-2.5 text-xs text-muted-foreground'>
              No steps yet.
            </p>
          {/if}

          <div class='rule-add'>
            {#if textDraft}
              <div class='macro-text-field'>
                <input
                  class='macro-text'
                  aria-label='New text for Macro {entry.slot}'
                  pattern='[\x00-\x7f]*'
                  {@attach node => node.focus()}
                  bind:value={textDraft.value}
                  disabled={textDraft.saving}
                  onkeydown={(e) => {
                    if (e.key === 'Escape') delete textDrafts[entry.slot]
                    if (e.key === 'Enter' && !e.isComposing) void appendText(entry.slot)
                  }}
                />
                <span role='alert'>Not saved. {MACRO_TEXT_HINT}</span>
              </div>
              <Button disabled={!textDraft.value || textDraft.saving} onclick={() => appendText(entry.slot)}>Add text</Button>
              <IconBtn icon='rmk:x' title='Cancel text step' disabled={textDraft.saving} onclick={() => (textDrafts[entry.slot] = undefined)} />
            {:else if !locked && !full}
              <Select
                label='Add step to Macro {entry.slot}'
                placeholder='Add step'
                value=''
                items={STEP_KINDS.filter(k => k.kind !== 'pause' || !steps.some(s => s.kind === 'pause'))
                  .map(k => ({ value: k.kind, label: k.label }))}
                onchange={v => addStep(entry.slot, v as StepKind)}
              />
            {/if}
          </div>
        </SlotCard>
      {/each}

      {#if rules.visible.length === 0}
        <EmptyCard>No macros yet.</EmptyCard>
      {/if}
    </div>
  {/if}
</ScreenScroll>

{#if picking}
  {@const step = slots[picking.slot]?.[picking.at]}
  <PickerOverlay
    {caps}
    target={picking}
    macroOnly
    title={picking.append ? 'Choose step key' : 'Change step key'}
    binding={step && 'action' in step ? { Single: step.action } : undefined}
    onpick={pickKey}
    subtitle='Macro {picking.slot} · Step {picking.at + 1}'
    onclose={() => (picking = null)}
  />
{/if}
