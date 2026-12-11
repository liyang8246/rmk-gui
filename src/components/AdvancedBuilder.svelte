<script lang='ts'>
  import type { CatalogEntry, CatalogGroup } from '../lib/keycatalog'
  import type { Action, HidKeyCode, KeyAction, ModifierCombination } from '../rynk'
  import { asAction } from '../lib/keycatalog'
  import { actionLabel, MOD_FLAGS, NO_MODIFIERS } from '../lib/keycode'
  import { DEFAULT_PROFILE, referencedProfileIds } from '../lib/morse-profiles'
  import { basicExtras, slotKeys } from '../lib/picker-groups'
  import { screens } from '../lib/screens.svelte'
  import { keyboardStore } from '../stores'
  import KeyboardBasic from './KeyboardBasic.svelte'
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
    const ids = referencedProfileIds(keyboardStore.config)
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

  const quickLeft = ['Editing', 'Letters', 'Punctuation', 'Numbers']
  const quickRight = ['Navigation', 'Function keys', 'Volume']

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

{#snippet choices(entries: CatalogEntry[])}
  <div class='picker-key-row'>
    {#each entries as entry (entry.id)}
      <MiniKey
        label={entry.label}
        title={entry.title}
        w={Math.min(3, Math.max(1, entry.label.length * 0.19))}
        onpick={() => pick(entry)}
      />
    {/each}
  </div>
{/snippet}

{#snippet choiceGroups(rows: CatalogGroup[])}
  {#each rows as row (row.name)}
    <section>
      <h3>{row.name}</h3>
      {#if row.name === 'Modifiers'}
        {#each ['Left', 'Right'] as side (side)}
          <div class='mb-1 flex items-center gap-2'>
            <span class='w-10 text-xs text-muted-foreground'>{side}</span>
            {@render choices(row.entries.filter(entry => entry.id.startsWith(side[0]!)))}
          </div>
        {/each}
      {:else}
        {@render choices(row.entries)}
      {/if}
    </section>
  {/each}
{/snippet}

<div class='picker-column'>
  {#if kind === 'tap-hold'}
    <div class='picker-builder-toolbar'>
      <div class='tap-hold-slots' role='group' aria-label='Tap and Hold'>
        <button class='desktop-hover desktop-tab gap-2' type='button' data-active={slot === 'tap' || undefined} aria-pressed={slot === 'tap'} onclick={() => switchSlot('tap')}>
          Tap <span>{tap === undefined ? '—' : actionLabel(tap)}</span>
        </button>
        <button class='desktop-hover desktop-tab gap-2' type='button' data-active={slot === 'hold' || undefined} aria-pressed={slot === 'hold'} onclick={() => switchSlot('hold')}>
          Hold <span>{hold === undefined ? '—' : actionLabel(hold)}</span>
        </button>
      </div>
      <div class='flex items-center gap-1.5 text-xs text-muted-foreground'>
        Profile
        <Select
          label='Profile'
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
    <div class='picker-builder-toolbar flex-wrap'>
      <span class='text-xs text-muted-foreground'>With modifiers</span>
      {#each ['left', 'right'] as side (side)}
        <div class='flex gap-1' role='group' aria-label={`${side} modifiers`}>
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
    <div class='picker-slot-groups'>
      {@render choiceGroups(shown)}
    </div>
  {/if}
</div>
