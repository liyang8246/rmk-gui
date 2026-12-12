<script lang='ts'>
  import type { MacroStep, StepKind } from '../lib/macro-editor'
  import type { KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { tick } from 'svelte'
  import { flip } from 'svelte/animate'
  import { prefersReducedMotion } from 'svelte/motion'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import Button from '../components/ui/Button.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import KeyChip from '../components/ui/KeyChip.svelte'
  import Overlay from '../components/ui/Overlay.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import SlotCard from '../components/ui/SlotCard.svelte'
  import { asAction } from '../lib/keycatalog'
  import { actionLabel } from '../lib/keycode'
  import { fromSteps, MAX_DELAY_MS, moveStep, stepKeys, toSteps, validateMacro } from '../lib/macro-editor'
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

  let picking = $state<{ slot: number, at: number } | null>(null)
  let draft = $state<number | null>(null)
  let dragging = $state<{ slot: number, from: number } | null>(null)
  let dropAt = $state<number | null>(null)

  const caps = $derived(keyboardStore.device?.capabilities)
  const macros = $derived(keyboardStore.config?.macros ?? [])
  const demo = $derived(keyboardStore.isDemo)
  const space = $derived(demo ? macros.length : caps?.max_macros ? caps.macro_space_size : 0)
  const used = $derived(demo ? macros.filter(ops => ops.length).length : keyboardStore.macroBytes)
  const slots = $derived(macros.map(toSteps))
  const locked = $derived(!caps?.macros_writable)
  const visible = $derived(slots.map((steps, slot) => ({ steps, slot }))
    .filter(e => e.steps.length > 0 || e.slot === draft))
  const firstFree = $derived(slots.findIndex(s => s.length === 0))
  const newTitle = $derived(locked ? 'Macros are read-only on this keyboard' : firstFree < 0 ? 'Every slot is in use' : undefined)

  function update(slot: number, steps: MacroStep[]) {
    const ops = fromSteps(steps)
    const error = validateMacro(ops)
    if (error) {
      toast.warning(error)
      return
    }
    void keyboardStore.setMacro(slot, ops).mapErr(e => toast.error(describeKeyboardError(e)))
  }

  function add() {
    if (firstFree >= 0) draft = firstFree
  }

  function remove(slot: number) {
    const steps = slots[slot]
    if (draft === slot) draft = null
    // A draft nothing was written to has nothing to clear on the keyboard.
    if (!steps || steps.length === 0) return
    update(slot, [])
    toast.success(`Deleted macro ${slot}`)
  }

  function addStep(slot: number, kind: StepKind) {
    const step: MacroStep = kind === 'text'
      ? { kind, value: 'text' }
      : kind === 'delay'
      ? { kind, ms: 100 }
      : kind === 'pause'
      ? { kind }
      : { kind, action: { Key: { Hid: 'A' } } }
    update(slot, [...(slots[slot] ?? []), step])
  }

  function replaceStep(slot: number, at: number, step: MacroStep) {
    update(slot, (slots[slot] ?? []).map((s, i) => (i === at ? step : s)))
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
    picking = null
    if (!target || action === null || (typeof action === 'object' && 'TriggerMacro' in action)) return
    const step = slots[target.slot]?.[target.at]
    if (step && 'action' in step) replaceStep(target.slot, target.at, { ...step, action })
  }

  function stepName(step: MacroStep): string {
    return 'action' in step ? actionLabel(step.action) : ''
  }
</script>

<ScreenScroll title='Macros'>
  {#snippet actions()}
    {#if space > 0}
      <span class='self-center text-xs text-muted-foreground tabular-nums'>
        {used} / {space} {demo ? 'slots' : 'bytes'}
      </span>
      <Button
        variant='brand'
        disabled={locked || firstFree < 0}
        title={newTitle}
        onclick={add}
      >
        <Icon icon='lucide:plus' width={15} height={15} />
        New macro
      </Button>
    {/if}
  {/snippet}

  {#if space === 0}
    <EmptyCard>This firmware has no macro slots.</EmptyCard>
  {:else}
    {#if locked}
      <p class='mb-3 text-sm text-muted-foreground'>Macros are read-only on this keyboard.</p>
    {/if}

    <div class='flex flex-col gap-3'>
      {#each visible as entry (entry.slot)}
        {@const steps = entry.steps}
        {@const keys = stepKeys(steps)}
        <SlotCard
          label='Macro {entry.slot}'
          fresh={entry.slot === draft && steps.length === 0}
          deleteTitle='Delete macro'
          deleteDisabled={locked}
          ondelete={() => remove(entry.slot)}
        >
          {#if steps.length > 0}
            <div class='macro-step-head rule-head'>
              <span>Step</span><span>Action</span><span>Value</span>
            </div>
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
                    <Icon icon='lucide:grip-vertical' width={14} height={14} />
                  </button>
                  <span class='w-4.5 text-right text-xs text-muted-foreground'>{i + 1}</span>
                  <span class='macro-step-kind text-xs'>
                    {STEP_KINDS.find(k => k.kind === step.kind)?.label}
                  </span>

                  {#if step.kind === 'text'}
                    <input
                      class={`
                        h-8 min-w-0 flex-1 basis-full rounded-md border
                        border-input bg-background px-2.5 text-[12.5px]
                        text-foreground outline-none
                        sm:basis-0
                      `}
                      aria-label='Text for step {i + 1}'
                      disabled={locked}
                      value={step.value}
                      onchange={e => replaceStep(entry.slot, i, { kind: 'text', value: e.currentTarget.value })}
                    />
                  {:else if step.kind === 'delay'}
                    <input
                      class={`
                        h-8 w-28 rounded-md border border-input bg-background
                        px-2.5 font-mono text-[12.5px] text-foreground
                        outline-none
                      `}
                      type='number'
                      min='0'
                      max={MAX_DELAY_MS}
                      aria-label='Delay for step {i + 1}'
                      disabled={locked}
                      value={step.ms}
                      onchange={e => replaceStep(entry.slot, i, { kind: 'delay', ms: e.currentTarget.valueAsNumber || 0 })}
                    />
                    <span class='text-xs text-muted-foreground'>ms</span>
                  {:else if step.kind === 'pause'}
                    <span class='text-xs text-muted-foreground'>Continue when the macro key is released</span>
                  {:else}
                    <KeyChip
                      label={stepName(step)}
                      title='Change the key for step {i + 1}'
                      disabled={locked}
                      onclick={() => (picking = { slot: entry.slot, at: i })}
                    />
                  {/if}

                  <span class='flex-1'></span>
                  <IconBtn
                    icon='lucide:x'
                    title='Remove step {i + 1}'
                    size={28}
                    disabled={locked}
                    onclick={() => removeStep(entry.slot, i)}
                  />
                </div>
              {/each}
            </div>
          {:else}
            <p class='text-xs text-muted-foreground'>
              No steps yet.
            </p>
          {/if}

          <div class='flex items-center'>
            {#if !locked && (demo || used < space)}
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

      {#if visible.length === 0}
        <EmptyCard>No macros yet.</EmptyCard>
      {/if}
    </div>
  {/if}
</ScreenScroll>

{#if picking}
  <Overlay
    title='Step key'
    subtitle='Macro {picking.slot} · step {picking.at + 1}'
    onclose={() => (picking = null)}
  >
    <KeycodeSelect {caps} macroOnly onpick={pickKey} />
  </Overlay>
{/if}
