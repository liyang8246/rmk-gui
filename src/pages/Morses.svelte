<script lang='ts'>
  import type { MorseStep } from '../lib/morse'
  import type { Action, KeyAction, Morse } from '../rynk'
  import { tick } from 'svelte'
  import BehaviorTimingField from '../components/BehaviorTimingField.svelte'
  import MorseProfiles from '../components/MorseProfiles.svelte'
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
  import SlotCard from '../components/ui/SlotCard.svelte'
  import { asAction } from '../lib/keycatalog'
  import { ruleLegend } from '../lib/legend'
  import { decodePattern, DOUBLE_TAP, encodePattern, HOLD, HOLD_AFTER_TAP, MAX_PATTERN_STEPS, patternName, TAP } from '../lib/morse'
  import { emptyMorseSlot, ruleSlots } from '../lib/rule-slots'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { emptyMorse } from '../stores/keyboard/slots'

  const PRESETS = [TAP, HOLD, DOUBLE_TAP, HOLD_AFTER_TAP]
  const TABS = [
    { value: 'morse', label: 'Morse' },
    { value: 'timing', label: 'Timing' },
  ] as const

  let tab = $state<'morse' | 'timing'>('morse')
  /// Set while the action picker overlay is open: which slot, and which
  /// pattern the picked action will be bound to.
  let picking = $state<{ slot: number, pattern: number } | null>(null)
  /// Custom-pattern draft, one card at a time.
  let building = $state<{ slot: number, steps: MorseStep[] } | null>(null)
  let draft = $state<number | null>(null)
  let profilesEl: HTMLElement | null = null

  const caps = $derived(keyboardStore.device?.capabilities)
  const behavior = $derived(keyboardStore.config?.behavior)
  const morses = $derived(keyboardStore.config?.morses ?? [])
  const rules = $derived(ruleSlots(morses, draft, emptyMorseSlot))
  const maxPatterns = $derived(caps?.max_patterns_per_key ?? 0)
  const hasTiming = $derived(!!behavior)

  function save(slot: number, morse: Morse) {
    return keyboardStore.setMorse(slot, morse).orTee(e => toast.error(describeKeyboardError(e)))
  }

  function remove(slot: number) {
    const morse = morses[slot]
    if (draft === slot) draft = null
    if (building?.slot === slot) building = null
    if (!morse || emptyMorseSlot(morse)) return
    void save(slot, emptyMorse()).andTee(() => toast.success(`Deleted Morse key ${slot}`))
  }

  function apply(action: KeyAction) {
    const target = picking
    if (!target) return
    const plain = asAction(action)
    if (plain === null) {
      toast.warning('A morse action must be a plain key')
      return false
    }
    const morse = morses[target.slot]
    if (!morse) return
    const at = morse.actions.findIndex(([p]) => p === target.pattern)
    const actions: [number, Action][] = at >= 0
      ? morse.actions.map(([p, a], i) => (i === at ? [p, plain] : [p, a]))
      : [...morse.actions, [target.pattern, plain]]
    const patternDraft = at < 0 && building?.slot === target.slot ? building : null
    if (patternDraft) building = null
    void save(target.slot, { ...morse, actions }).orTee(() => {
      if (patternDraft && !building) building = patternDraft
    })
  }

  function dropPattern(slot: number, pattern: number) {
    const morse = morses[slot]
    if (!morse) return
    save(slot, { ...morse, actions: morse.actions.filter(([p]) => p !== pattern) })
  }

  function pickFor(slot: number, pattern: number) {
    const morse = morses[slot]
    if (morse && morse.actions.every(([p]) => p !== pattern) && morse.actions.length >= maxPatterns) {
      toast.warning(`A Morse key can have up to ${maxPatterns} patterns.`)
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
    pickFor(b.slot, pattern)
  }

  function attachProfiles(node: HTMLElement) {
    profilesEl = node
    return () => {
      if (profilesEl === node) profilesEl = null
    }
  }

  function selectProfile(slot: number, value: string) {
    const morse = morses[slot]
    if (!morse) return
    if (value === 'manage') {
      screens.profileView = `morse:${slot}`
      tab = 'timing'
      void tick().then(() => {
        if (tab !== 'timing') return
        profilesEl?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
      })
    }
    else if (value === 'default') {
      save(slot, { ...morse, profile: emptyMorse().profile })
    }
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

{#snippet tabs()}
  <Segmented variant='capsule' items={TABS} value={tab} label='Morse sections' onchange={next => (tab = next)} />
{/snippet}

<ScreenScroll
  title='Morse'
  count={tab === 'morse' && morses.length ? `${rules.used} / ${morses.length}` : undefined}
  heading={hasTiming ? tabs : undefined}
>
  {#snippet actions()}
    {#if tab === 'morse' && morses.length > 0}
      <NewRule label='New Morse key' firstFree={rules.firstFree} bind:draft />
    {/if}
  {/snippet}

  {#if tab === 'timing' && hasTiming}
    {#if behavior?.morse_default_profile}
      <section class='profiles-section timing-section' {@attach attachProfiles}>
        <MorseProfiles />
      </section>
    {/if}
    <section class='timing-section'>
      <BehaviorTimingField field='morse_prior_idle_time_ms' label='Flow tap window' />
    </section>
  {:else if morses.length === 0}
    <EmptyCard>This keyboard doesn’t support Morse keys.</EmptyCard>
  {:else}
    <div class='rule-list'>
      {#each rules.visible as entry (entry.slot)}
        {@const morse = entry.item}
        {@const adding = picking?.slot === entry.slot && !morse.actions.some(([p]) => p === picking?.pattern)}
        <SlotCard
          label='Morse {entry.slot}'
          fresh={entry.fresh}
          deleteTitle='Delete Morse key'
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
                { value: 'manage', label: 'Manage profiles…' },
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
                <div class='morse-rule-row rule-row' data-editing={(picking?.slot === entry.slot && picking.pattern === pattern) || undefined}>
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
            <p class='py-2.5 text-xs text-muted-foreground'>
              No patterns yet.
            </p>
          {/if}

          <div class='rule-add flex-wrap gap-1.5' data-picker-origin={(adding && building?.slot !== entry.slot) || undefined}>
            {#if building?.slot === entry.slot}
              {@const b = building}
              <span class='
                inline-flex h-8 items-center gap-1.5 rounded-md bg-base-200 px-2
              '>
                {#if b.steps.length}
                  {@render patternChips(encodePattern(b.steps))}
                {:else}
                  <span class='text-xs text-muted-foreground'>Tap or hold…</span>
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
              <span class='inline-flex' data-picker-origin={adding || undefined}>
                <IconBtn
                  icon='lucide:check'
                  title='Pick the action for this pattern'
                  size={28}
                  disabled={b.steps.length === 0}
                  onclick={confirmBuild}
                />
              </span>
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

      {#if rules.visible.length === 0}
        <EmptyCard>No Morse keys yet.</EmptyCard>
      {/if}
    </div>

  {/if}
</ScreenScroll>

{#if picking}
  {@const editing = picking}
  {@const action = morses[editing.slot]?.actions.find(([pattern]) => pattern === editing.pattern)?.[1]}
  <PickerOverlay
    {caps}
    target={picking}
    actionOnly
    title='{patternName(picking.pattern)} action'
    subtitle='Morse {picking.slot}'
    binding={action ? { Single: action } : undefined}
    onpick={apply}
    onclose={() => (picking = null)}
  />
{/if}
