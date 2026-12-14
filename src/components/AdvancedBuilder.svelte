<script lang='ts'>
  import type { CatalogEntry, CatalogGroup } from '../lib/keycatalog'
  import type { Action, HidKeyCode, KeyAction, ModifierCombination } from '../rynk'
  import { asAction } from '../lib/keycatalog'
  import { actionLabel, hidLegend, MOD_FLAGS, NO_MODIFIERS } from '../lib/keycode'
  import { DEFAULT_PROFILE } from '../lib/morse-profiles'
  import { basicExtras, pickerLabel, pickerWidth, slotKeys } from '../lib/picker-groups'
  import { screens } from '../lib/screens.svelte'
  import { keyboardStore } from '../stores'
  import KeyboardBasic from './KeyboardBasic.svelte'
  import LayerPicker from './LayerPicker.svelte'
  import MiniKey from './MiniKey.svelte'
  import IconBtn from './ui/IconBtn.svelte'
  import Select from './ui/Select.svelte'
  import ToggleChip from './ui/ToggleChip.svelte'

  type Slot = 'tap' | 'hold'

  interface Props {
    kind: 'tap-hold' | 'modifiers'
    groups: CatalogGroup[]
    query: string
    binding?: KeyAction
    onpick: (action: KeyAction, step?: boolean) => void
    onslot: (role: Slot) => void
  }

  const { kind, groups, query, binding, onpick, onslot }: Props = $props()

  let slot = $state<Slot>('tap')
  let draft = $state.raw<{ binding: KeyAction | undefined, tap?: Action, hold?: Action }>()
  let draftProfile = $state.raw<{ binding: KeyAction | undefined, id: number }>()
  let editedMods = $state<ModifierCombination>()
  const mods = $derived(editedMods ?? (
    binding && typeof binding === 'object' && 'Single' in binding && typeof binding.Single === 'object' && 'KeyWithModifier' in binding.Single
      ? binding.Single.KeyWithModifier[1]
      : NO_MODIFIERS
  ))

  const tapHold = $derived(binding && typeof binding === 'object' && 'TapHold' in binding ? binding.TapHold : undefined)
  const tap = $derived(draft && draft.binding === binding ? draft.tap : tapHold?.[0])
  const hold = $derived(draft && draft.binding === binding ? draft.hold : tapHold?.[1])
  const profile = $derived(draftProfile && draftProfile.binding === binding ? draftProfile.id : tapHold?.[2] ?? DEFAULT_PROFILE)
  const profiles = $derived.by(() => {
    const ids = [...keyboardStore.tapHoldProfileIds]
    if (profile !== DEFAULT_PROFILE && !ids.includes(profile)) ids.push(profile)
    return ids.map(id => ({ value: String(id), label: `Profile ${id}` }))
  })

  function chooseProfile(next: string) {
    if (next === 'manage') {
      screens.openProfile(profile === DEFAULT_PROFILE ? 'default' : `profile:${profile}`)
      return
    }
    const id = Number(next)
    draftProfile = { binding, id }
    if (tap !== undefined && hold !== undefined) onpick({ TapHold: [tap, hold, id] }, false)
  }
  const armed = $derived(Object.values(mods).some(Boolean))
  const validGroups = $derived.by(() => groups.map(group => ({
    name: group.name,
    entries: group.entries.filter(e => kind === 'modifiers'
      ? e.hid !== undefined
      : asAction(e.action) !== null),
  })).filter(group => group.entries.length > 0))
  const shown = $derived.by(() => {
    if (query) return validGroups
    if (kind === 'modifiers') {
      return [...basicExtras(validGroups), ...validGroups.filter(g => g.name !== 'Basic' && g.name !== 'Other')]
    }
    return slotKeys(validGroups, slot === 'hold')
  })

  function lines(row: CatalogGroup) {
    const split = ({ 'Letters': 13, 'Function keys': 6, 'Navigation': 4 } as Record<string, number>)[row.name]
    return split ? [row.entries.slice(0, split), row.entries.slice(split)] : [row.entries]
  }

  const quickLeft = ['Editing', 'Letters', 'Punctuation', 'Numbers']
  const quickRight = $derived(slot === 'hold' ? ['Navigation', 'Function keys'] : ['Navigation', 'Function keys', 'Volume'])

  function slotName(action: Action) {
    if (typeof action === 'object' && 'LayerOn' in action) return `Layer ${action.LayerOn}`
    if (typeof action === 'object' && 'Key' in action && typeof action.Key === 'object' && 'Hid' in action.Key) {
      const { label, qualifier } = hidLegend(action.Key.Hid)
      if (qualifier === 'left' || qualifier === 'right') {
        return `${qualifier === 'left' ? 'Left' : 'Right'} ${action.Key.Hid.slice(1).replace('Gui', 'GUI')}`
      }
      return label
    }
    return actionLabel(action)
  }

  function switchSlot(next: Slot) {
    slot = next
    onslot(next)
  }

  function pickHid(code: HidKeyCode) {
    if (armed) onpick({ Single: { KeyWithModifier: [code, { ...mods }] } })
  }

  function pick(entry: CatalogEntry) {
    if (kind === 'modifiers') {
      if (entry.hid) pickHid(entry.hid)
      return
    }
    const action = asAction(entry.action)
    if (action === null) return
    const next = { binding, tap, hold, [slot]: action }
    draft = next
    const other = slot === 'tap' ? 'hold' : 'tap'
    if (next.tap !== undefined && next.hold !== undefined) {
      onpick({ TapHold: [next.tap, next.hold, profile] })
    }
    else {
      switchSlot(other)
    }
  }
</script>

{#snippet choices(entries: CatalogEntry[], modifier = false)}
  <div class='picker-key-row'>
    {#each entries as entry (entry.id)}
      {@const label = pickerLabel(entry)}
      <MiniKey
        {label}
        height={kind === 'tap-hold' ? 28 : 32}
        width={modifier ? 59 : pickerWidth(label)}
        action={entry.action}
        draggable={false}
        title={entry.title}
        onpick={() => pick(entry)}
      />
    {/each}
  </div>
{/snippet}

{#snippet choiceGroups(rows: CatalogGroup[])}
  {#each rows as row (row.name)}
    <section class='picker-group'>
      <h3>{row.name}</h3>
      {#if !query && row.name === 'Momentary layers'}
        <LayerPicker entries={row.entries} momentary onpick={pick} />
      {:else if !query && (row.name === 'Layer' || row.name === 'Other layer actions')}
        <LayerPicker entries={row.entries} onpick={pick} />
      {:else if row.name === 'Modifiers' && slot === 'hold'}
        {#each ['Left', 'Right'] as side (side)}
          <div class='modifier-row'>
            <span class='modifier-side'>{side}</span>
            {@render choices(row.entries.filter(entry => entry.id.startsWith(side[0]!)), true)}
          </div>
        {/each}
      {:else}
        {#each lines(row) as line (line[0]?.id)}
          {@render choices(line)}
        {/each}
      {/if}
    </section>
  {/each}
{/snippet}

<div class='picker-column'>
  {#if kind === 'tap-hold'}
    <div class='picker-builder-toolbar'>
      <div class='tap-hold-slots' role='group' aria-label='Tap and Hold'>
        <button class='slot-choice' type='button' data-active={slot === 'tap' || undefined} aria-pressed={slot === 'tap'} onclick={() => switchSlot('tap')}>
          Tap <span>{tap === undefined ? '—' : slotName(tap)}</span>
        </button>
        <button class='slot-choice' type='button' data-active={slot === 'hold' || undefined} aria-pressed={slot === 'hold'} onclick={() => switchSlot('hold')}>
          Hold <span>{hold === undefined ? '—' : slotName(hold)}</span>
        </button>
      </div>
      <div class='flex items-center gap-1.5 text-xs text-muted-foreground'>
        <Select
          label='Profile'
          prefix='Profile'
          value={String(profile)}
          items={[
            { value: String(DEFAULT_PROFILE), label: 'Default' },
            ...profiles,
            { value: 'manage', label: 'Manage Profiles…' },
          ]}
          onchange={chooseProfile}
        />
      </div>
    </div>
  {:else}
    <div class='picker-builder-toolbar modifier-toolbar'>
      <span class='text-xs text-muted-foreground'>With modifiers</span>
      {#each ['left', 'right'] as side (side)}
        <div class='modifier-cluster' role='group' aria-label={`${side} modifiers`}>
          {#each MOD_FLAGS.filter(([flag]) => flag.startsWith(side)) as [flag] (flag)}
            <ToggleChip pressed={mods[flag]} onclick={() => (editedMods = { ...mods, [flag]: !mods[flag] })}>
              {flag.replace('_ctrl', ' Ctrl').replace('_shift', ' Shift').replace('_alt', ' Alt').replace('_gui', ' GUI').replace(/^./, letter => letter.toUpperCase())}
            </ToggleChip>
          {/each}
        </div>
      {/each}
      {#if armed}
        <IconBtn icon='lucide:x' title='Clear modifiers' onclick={() => (editedMods = { ...NO_MODIFIERS })} />
      {/if}
    </div>
  {/if}

  {#if kind === 'modifiers' && armed && !query}
    <h3 class='modifier-caption'>Key</h3>
    <KeyboardBasic onpick={pickHid} />
  {/if}
  {#if kind === 'tap-hold' && !query}
    {#if slot === 'hold'}
      <div class='picker-quick-columns picker-slot-groups'>
        {@render choiceGroups(shown.filter(g => g.name === 'Modifiers' || g.name === 'Momentary layers'))}
      </div>
    {/if}
    <div class='picker-quick-columns picker-slot-groups'>
      <div>{@render choiceGroups(shown.filter(g => quickLeft.includes(g.name)))}</div>
      <div>{@render choiceGroups(shown.filter(g => quickRight.includes(g.name)))}</div>
    </div>
    <div class='picker-slot-groups'>
      {@render choiceGroups(shown.filter(g => !quickLeft.includes(g.name) && !quickRight.includes(g.name)
        && !(slot === 'hold' && (g.name === 'Modifiers' || g.name === 'Momentary layers'))))}
    </div>
  {:else if kind === 'tap-hold' || armed}
    <div class={kind === 'modifiers' && !query
      ? 'picker-groups picker-rows'
      : `picker-slot-groups`}>
      {@render choiceGroups(shown)}
    </div>
  {/if}
</div>
