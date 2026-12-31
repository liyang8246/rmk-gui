<script lang='ts'>
  import type { CatalogEntry, CatalogGroup } from '../lib/keycatalog'
  import type { ProfileView } from '../lib/screens.svelte'
  import type { Action, HidKeyCode, KeyAction, ModifierCombination } from '../rynk'
  import { DEFAULT_STICKY_PROFILE, sticky } from '../lib/action-eq'
  import { asAction, TAP_HOLD_MODIFIERS } from '../lib/keycatalog'
  import { actionName, modifierLabel, NO_MODIFIERS, sameKeyAction } from '../lib/keycode'
  import { DEFAULT_PROFILE } from '../lib/morse-profiles'
  import { basicExtras, pickerLabel, pickerWidth, slotKeys } from '../lib/picker-groups'
  import { screens } from '../lib/screens.svelte'
  import { keyboardStore } from '../stores'
  import KeyboardBasic from './KeyboardBasic.svelte'
  import LayerPicker from './LayerPicker.svelte'
  import MiniKey from './MiniKey.svelte'
  import ModifierChips from './ModifierChips.svelte'
  import IconBtn from './ui/IconBtn.svelte'
  import Select from './ui/Select.svelte'

  type Slot = 'tap' | 'hold'

  interface Props {
    kind: 'tap-hold' | 'modifiers' | 'sticky'
    groups: CatalogGroup[]
    query: string
    binding?: KeyAction
    target?: string
    activeSlot: Slot
    showCurrent: boolean
    onpick: (action: KeyAction, step?: boolean) => void
    onslot: (role: Slot) => void
    onmanageprofile?: (view: ProfileView) => void
  }

  const { kind, groups, query, binding, target, activeSlot: slot, showCurrent, onpick, onslot, onmanageprofile }: Props = $props()

  // Reset edits when the target changes without rebuilding the candidate grid.
  let draft = $derived<{ target?: string, mods?: ModifierCombination }>({ target })
  const modified = $derived(binding && typeof binding === 'object' && 'Single' in binding && typeof binding.Single === 'object' && 'KeyWithModifier' in binding.Single
    ? binding.Single.KeyWithModifier
    : undefined)
  const mods = $derived(draft.mods ?? modified?.[1] ?? NO_MODIFIERS)
  const currentHid = $derived(showCurrent ? modified?.[0] : undefined)

  const tapHold = $derived(binding && typeof binding === 'object' && 'TapHold' in binding ? binding.TapHold : undefined)
  let pair = $derived({ target, binding, tap: tapHold?.[0], hold: tapHold?.[1], profile: tapHold?.[2] ?? DEFAULT_PROFILE })
  const { tap, hold, profile } = $derived(pair)
  const held = $derived(binding && typeof binding === 'object' && 'Sticky' in binding ? binding.Sticky : undefined)
  let stickyChoice = $derived({ target, held: held?.[0], profile: held?.[1] ?? DEFAULT_STICKY_PROFILE })
  const selected = $derived(kind === 'sticky' ? stickyChoice.held : slot === 'tap' ? tap : hold)
  const current = $derived<KeyAction | undefined>(!showCurrent || selected === undefined ? undefined : (selected === 'No' ? 'No' : { Single: selected }))
  const profiles = $derived.by(() => {
    const ids = keyboardStore.tapHoldProfileIds
    const items = ids.map(id => ({ value: String(id), label: `Profile ${id}` }))
    if (profile !== DEFAULT_PROFILE && !ids.includes(profile))
      items.push({ value: String(profile), label: `Profile ${profile} (unverified)` })
    return items
  })

  function chooseProfile(next: string) {
    if (next === 'manage') {
      const view: ProfileView = profile === DEFAULT_PROFILE ? 'default' : `profile:${profile}`
      if (onmanageprofile) onmanageprofile(view)
      else screens.openProfile(view)
      return
    }
    const id = Number(next)
    pair = { ...pair, profile: id }
    if (tap !== undefined && hold !== undefined) onpick({ TapHold: [tap, hold, id] }, false)
  }
  const stickyProfiles = $derived.by(() => {
    const items = (keyboardStore.config?.stickyProfiles ?? []).map((_, id) => ({ value: String(id), label: `Profile ${id}` }))
    const { profile } = stickyChoice
    if (profile !== DEFAULT_STICKY_PROFILE && profile >= items.length)
      items.push({ value: String(profile), label: `Profile ${profile} (unavailable)` })
    return items
  })

  function chooseStickyProfile(next: string) {
    if (next === 'manage') return screens.openStickyProfile(stickyChoice.profile)
    stickyChoice = { ...stickyChoice, profile: Number(next) }
    if (stickyChoice.held !== undefined) onpick(sticky(stickyChoice.held, stickyChoice.profile), false)
  }
  const armed = $derived(Object.values(mods).some(Boolean))
  // A sticky key keeps its action held, so one-time actions such as macros are left out.
  function holdable({ id, action, hid }: CatalogEntry) {
    return action !== 'No' && asAction(action) !== null && (hid !== undefined || id.startsWith('MO '))
  }
  const validGroups = $derived.by(() => groups.map(group => ({
    name: group.name,
    entries: group.entries.filter(e => kind === 'modifiers'
      ? e.hid !== undefined
      : kind === 'sticky' ? holdable(e) : asAction(e.action) !== null),
  })).filter(group => group.entries.length > 0))
  const layered = $derived(kind === 'sticky' || slot === 'hold')
  const shown = $derived.by(() => {
    if (query) {
      if (kind === 'modifiers') return validGroups
      const entries = TAP_HOLD_MODIFIERS.filter(e => e.title?.toLowerCase().includes(query) || e.id.toLowerCase().includes(query))
      return entries.length ? [{ name: 'Modifier actions', entries }, ...validGroups] : validGroups
    }
    if (kind === 'modifiers') {
      return [...basicExtras(validGroups), ...validGroups.filter(g => g.name !== 'Basic' && g.name !== 'Other')]
    }
    const rows = slotKeys(validGroups, layered)
    const modifiers = rows.find(row => row.name === 'Modifiers')
    if (modifiers) {
      if (kind === 'tap-hold') rows.push({ name: 'HID modifier keys', entries: modifiers.entries })
      modifiers.entries = TAP_HOLD_MODIFIERS
    }
    return rows
  })

  function lines(row: CatalogGroup) {
    const split = ({ 'Letters': 13, 'Function keys': 6, 'Navigation': 4 } as Record<string, number>)[row.name]
    return split ? [row.entries.slice(0, split), row.entries.slice(split)] : [row.entries]
  }

  const quickLeft = ['Editing', 'Letters', 'Punctuation', 'Numbers']
  const quickRight = $derived(layered ? ['Navigation', 'Function keys'] : ['Navigation', 'Function keys', 'Volume'])

  function slotName(action: Action) {
    if (typeof action === 'object' && 'LayerOn' in action) return `Layer ${action.LayerOn}`
    if (typeof action === 'object' && 'Modifier' in action) return `Mod(${modifierLabel(action.Modifier)})`
    return actionName(action)
  }

  function modifiedKey(code: HidKeyCode): KeyAction {
    return { Single: { KeyWithModifier: [code, { ...mods }] } }
  }

  function pickHid(code: HidKeyCode) {
    if (armed) onpick(modifiedKey(code))
  }

  function pick(entry: CatalogEntry) {
    if (kind === 'modifiers') {
      if (entry.hid) pickHid(entry.hid)
      return
    }
    const action = asAction(entry.action)
    if (action === null) return
    if (kind === 'sticky') {
      stickyChoice = { ...stickyChoice, held: action }
      onpick(sticky(action, stickyChoice.profile))
      return
    }
    pair = { ...pair, [slot]: action }
    if (pair.tap !== undefined && pair.hold !== undefined) {
      onpick({ TapHold: [pair.tap, pair.hold, pair.profile] })
    }
    else {
      onslot(slot === 'tap' ? 'hold' : 'tap')
    }
  }
</script>

{#snippet choices(entries: CatalogEntry[], modifier = false)}
  <div class='picker-key-row'>
    {#each entries as entry (entry.id)}
      {@const label = pickerLabel(entry, query)}
      <MiniKey
        {label}
        highlight={query}
        current={kind === 'modifiers'
          ? currentHid !== undefined && entry.hid === currentHid
          : current !== undefined && sameKeyAction(current, entry.action)}
        height={kind === 'modifiers' ? 32 : 28}
        width={modifier ? 59 : pickerWidth(label)}
        action={kind === 'sticky' ? sticky(asAction(entry.action)!, stickyChoice.profile) : entry.action}
        draggable={kind === 'sticky'}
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
        <LayerPicker entries={row.entries} {current} momentary onpick={pick} />
      {:else if !query && (row.name === 'Layer' || row.name === 'Other layer actions')}
        <LayerPicker entries={row.entries} {current} onpick={pick} />
      {:else if !query && (row.name === 'Modifiers' || row.name === 'HID modifier keys')}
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
        <button class='slot-choice' type='button' data-active={slot === 'tap' || undefined} aria-pressed={slot === 'tap'} onclick={() => onslot('tap')}>
          Tap <span>{tap === undefined ? '—' : slotName(tap)}</span>
        </button>
        <button class='slot-choice' type='button' data-active={slot === 'hold' || undefined} aria-pressed={slot === 'hold'} onclick={() => onslot('hold')}>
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
            { value: 'manage', label: 'Manage profiles…' },
          ]}
          onchange={chooseProfile}
        />
      </div>
    </div>
  {:else if kind === 'sticky'}
    <div class='picker-builder-toolbar text-xs text-muted-foreground'>
      <Select
        label='Profile'
        prefix='Profile'
        value={String(stickyChoice.profile)}
        items={[
          { value: String(DEFAULT_STICKY_PROFILE), label: 'Default' },
          ...stickyProfiles,
          { value: 'manage', label: 'Manage profiles…' },
        ]}
        onchange={chooseStickyProfile}
      />
    </div>
  {:else}
    <div class='picker-builder-toolbar modifier-toolbar'>
      <span class='text-xs text-muted-foreground'>With modifiers</span>
      <ModifierChips {mods} ontoggle={flag => (draft = { target, mods: { ...mods, [flag]: !mods[flag] } })} />
      <span class={['inline-flex', !armed && 'pointer-events-none invisible']} aria-hidden={!armed || undefined}>
        <IconBtn icon='lucide:x' title='Clear modifiers' disabled={!armed} onclick={() => (draft = { target, mods: NO_MODIFIERS })} />
      </span>
    </div>
  {/if}

  {#if kind === 'modifiers' && armed && !query}
    <h3 class='modifier-caption'>Key</h3>
    <KeyboardBasic onpick={pickHid} current={currentHid} dragAction={modifiedKey} />
  {/if}
  {#if kind !== 'modifiers' && !query}
    {#if layered}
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
        && !(layered && (g.name === 'Modifiers' || g.name === 'Momentary layers'))))}
    </div>
  {:else if query && !shown.length && (kind !== 'modifiers' || armed)}
    <p class='text-xs text-muted-foreground'>No matching keys.</p>
  {:else if kind !== 'modifiers' || armed}
    <div class={kind === 'modifiers' && !query
      ? 'picker-groups picker-rows'
      : `picker-slot-groups`}>
      {@render choiceGroups(shown)}
    </div>
  {/if}
</div>
