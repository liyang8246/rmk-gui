<script lang='ts'>
  import type { MorseStep } from '../lib/morse'
  import type { Action, KeyAction, Morse } from '../rynk'
  import Icon from '@iconify/svelte'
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
  import { pickerBindingLabel, ruleLegend } from '../lib/legend'
  import { decodePattern, DOUBLE_TAP, encodePattern, HOLD, HOLD_AFTER_TAP, MAX_PATTERN_STEPS, patternName, TAP } from '../lib/morse'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { emptyMorse } from '../stores/keyboard/slots'

  const PRESETS = [TAP, HOLD, DOUBLE_TAP, HOLD_AFTER_TAP]

  /// Set while the action picker overlay is open: which slot, and which
  /// pattern the picked action will be bound to.
  let picking = $state<{ slot: number, pattern: number } | null>(null)
  /// Custom-pattern draft, one card at a time.
  let building = $state<{ slot: number, steps: MorseStep[] } | null>(null)
  /// Slot drafted by "New morse key": shown as a card so the key is built in
  /// place. Nothing is written until the first pattern is bound; deleting a
  /// still-blank draft touches no storage.
  let draft = $state<number | null>(null)

  const caps = $derived(keyboardStore.device?.capabilities)
  const morses = $derived(keyboardStore.config?.morses ?? [])
  /// A slot with no bound patterns is free; the firmware always reports the
  /// full array, so a draft claims the first empty one.
  const visible = $derived(morses
    .map((morse, slot) => ({ morse, slot }))
    .filter(e => e.morse.actions.length > 0 || e.slot === draft))
  const usedCount = $derived(morses.filter(m => m.actions.length > 0).length)
  const firstFree = $derived(morses.findIndex(m => m.actions.length === 0))
  const maxPatterns = $derived(caps?.max_patterns_per_key ?? 0)

  function save(slot: number, morse: Morse) {
    void keyboardStore.setMorse(slot, morse).mapErr(e => toast.error(describeKeyboardError(e)))
  }

  function add() {
    if (firstFree >= 0) draft = firstFree
  }

  function remove(slot: number) {
    const morse = morses[slot]
    if (draft === slot) draft = null
    if (building?.slot === slot) building = null
    // A draft nothing was written to has nothing to clear on the keyboard.
    const empty = emptyMorse()
    if (!morse || JSON.stringify(morse) === JSON.stringify(empty)) return
    const had = morse.actions.length > 0
    save(slot, empty)
    if (had) toast.success(`Deleted morse key ${slot}`)
  }

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    const plain = asAction(action)
    if (plain === null) {
      toast.warning('A morse action must be a plain key')
      return
    }
    picking = null
    const morse = morses[target.slot]
    if (!morse) return
    const at = morse.actions.findIndex(([p]) => p === target.pattern)
    const actions: [number, Action][] = at >= 0
      ? morse.actions.map(([p, a], i) => (i === at ? [p, plain] : [p, a]))
      : [...morse.actions, [target.pattern, plain]]
    save(target.slot, { ...morse, actions })
  }

  function dropPattern(slot: number, pattern: number) {
    const morse = morses[slot]
    if (!morse) return
    save(slot, { ...morse, actions: morse.actions.filter(([p]) => p !== pattern) })
  }

  function pickFor(slot: number, pattern: number) {
    const morse = morses[slot]
    if (morse && morse.actions.every(([p]) => p !== pattern) && morse.actions.length >= maxPatterns) {
      toast.warning(`Limit: ${maxPatterns} patterns per morse key`)
      return
    }
    picking = { slot, pattern }
  }

  function confirmBuild() {
    const b = building
    if (!b || b.steps.length === 0) return
    const pattern = encodePattern(b.steps)
    const morse = morses[b.slot]
    if (morse?.actions.some(([p]) => p === pattern)) {
      toast.warning(`${patternName(pattern)} is already bound on this key`)
      return
    }
    building = null
    pickFor(b.slot, pattern)
  }

  function selectProfile(slot: number, value: string) {
    const morse = morses[slot]
    if (!morse) return
    if (value === 'manage') screens.openProfile(`morse:${slot}`)
    else if (value === 'default') save(slot, { ...morse, profile: emptyMorse().profile })
  }
</script>

{#snippet patternChips(pattern: number)}
  <span class='pattern-marks' aria-hidden='true'>
    {#each decodePattern(pattern) as step, i (i)}
      <span
        class={[
          'inline-block rounded-full bg-foreground',
          step === 'tap' ? 'size-[5px]' : 'h-[5px] w-3.5',
        ]}
      ></span>
    {/each}
  </span>
{/snippet}

<ScreenScroll title='Morse'>
  {#snippet actions()}
    {#if morses.length > 0}
      <span class='page-count'>
        {usedCount} / {morses.length}
      </span>
      <Button
        variant='brand'
        disabled={firstFree < 0}
        title={firstFree < 0 ? 'Every slot is in use' : undefined}
        onclick={add}
      >
        <Icon icon='rmk:plus' width={15} height={15} />
        New morse key
      </Button>
    {/if}
  {/snippet}

  {#if morses.length === 0}
    <EmptyCard>This firmware was built without morse keys.</EmptyCard>
  {:else}
    <div class='rule-list'>
      {#each visible as entry (entry.slot)}
        {@const morse = entry.morse}
        <SlotCard
          label='Morse {entry.slot}'
          fresh={entry.slot === draft && morse.actions.length === 0}
          deleteTitle='Delete morse key'
          ondelete={() => remove(entry.slot)}
        >
          {#snippet actions()}
            {@const mode = Object.values(morse.profile).some(value => value !== undefined && value !== null) ? 'custom' : 'default'}
            <Select
              prefix='Profile'
              label='Profile for Morse {entry.slot}'
              value={mode}
              items={[
                { value: 'default', label: 'Default' },
                ...(mode === 'custom' ? [{ value: 'custom', label: 'Custom' }] : []),
                { value: 'manage', label: 'Manage Profiles…' },
              ]}
              onchange={v => selectProfile(entry.slot, v)}
            />
          {/snippet}
          {#if morse.actions.length > 0}
            <div class='morse-rule-row rule-head'>
              <span>Pattern</span><span></span><span>Output</span><span></span>
            </div>
            <div class='flex flex-col'>
              {#each morse.actions as [pattern, action] (pattern)}
                <div class='morse-rule-row rule-row'>
                  <span class='morse-pattern'>
                    {@render patternChips(pattern)}{patternName(pattern)}
                  </span>
                  <Icon icon='rmk:arrow-right' class='text-muted-foreground' width={16} height={16} />
                  <div>
                    <span class='
                      mb-1 block text-xs text-muted-foreground
                      sm:hidden
                    '>Output</span>
                    <KeyChip
                      emphasis
                      {...ruleLegend({ Single: action }, caps)}
                      selected={picking?.slot === entry.slot && picking.pattern === pattern}
                      title='Change the {patternName(pattern).toLowerCase()} action'
                      onclick={() => pickFor(entry.slot, pattern)}
                    />
                  </div>
                  <IconBtn
                    icon='rmk:x'
                    title='Remove pattern'
                    size={28}
                    onclick={() => dropPattern(entry.slot, pattern)}
                  />
                </div>
              {/each}
            </div>
          {:else}
            <p class='text-xs text-muted-foreground'>
              No patterns yet.
            </p>
          {/if}

          <div class='rule-add flex-wrap gap-1.5'>
            {#if building?.slot === entry.slot}
              {@const b = building}
              <span class='
                inline-flex h-8 items-center gap-1.5 rounded-md bg-base-200 px-2
              '>
                {#if b.steps.length}
                  {@render patternChips(encodePattern(b.steps))}
                {:else}
                  <span class='text-xs text-muted-foreground'>tap or hold…</span>
                {/if}
              </span>
              <Button size='sm' disabled={b.steps.length >= MAX_PATTERN_STEPS} onclick={() => { b.steps = [...b.steps, 'tap'] }}>Tap</Button>
              <Button size='sm' disabled={b.steps.length >= MAX_PATTERN_STEPS} onclick={() => { b.steps = [...b.steps, 'hold'] }}>Hold</Button>
              <IconBtn
                icon='lucide:delete'
                title='Remove last step'
                size={28}
                disabled={b.steps.length === 0}
                onclick={() => { b.steps = b.steps.slice(0, -1) }}
              />
              <IconBtn
                icon='lucide:check'
                title='Pick the action for this pattern'
                size={28}
                disabled={b.steps.length === 0}
                onclick={confirmBuild}
              />
              <IconBtn
                icon='rmk:x'
                title='Cancel'
                size={28}
                onclick={() => (building = null)}
              />
            {:else if morse.actions.length < maxPatterns}
              <Select
                label='Add pattern to Morse {entry.slot}'
                placeholder='Add pattern'
                value=''
                items={[
                  ...PRESETS.filter(p => !morse.actions.some(([pattern]) => p === pattern))
                    .map(p => ({ value: String(p), label: patternName(p) })),
                  { value: 'custom', label: 'Custom…' },
                ]}
                onchange={(value) => {
                  if (value === 'custom') building = { slot: entry.slot, steps: [] }
                  else pickFor(entry.slot, Number(value))
                }}
              />
            {/if}
          </div>

        </SlotCard>
      {/each}

      {#if visible.length === 0}
        <EmptyCard>No morse keys yet.</EmptyCard>
      {/if}
    </div>

  {/if}
</ScreenScroll>

{#if picking}
  {@const editing = picking}
  {@const action = morses[editing.slot]?.actions.find(([pattern]) => pattern === editing.pattern)?.[1]}
  <Overlay
    title='{patternName(picking.pattern)} action'
    subtitle='Morse {picking.slot}'
    current={action ? pickerBindingLabel({ Single: action }, caps) : undefined}
    onclose={() => (picking = null)}
  >
    <KeycodeSelect {caps} actionOnly binding={action ? { Single: action } : undefined} onpick={apply} />
  </Overlay>
{/if}
