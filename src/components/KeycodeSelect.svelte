<script lang='ts'>
  import type { CatalogEntry, CatalogGroup } from '../lib/keycatalog'
  import type { DeviceCapabilities, HidKeyCode, KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { RadioGroup } from 'bits-ui'
  import { revealActiveTab } from '../lib/active-tab'
  import { catalog } from '../lib/catalog.svelte'
  import { actionCatalog, asAction, asHidKey } from '../lib/keycatalog'
  import { basicExtras, categoryRows, indexPicker, pickerGroups, pickerLabel, pickerWidth } from '../lib/picker-groups'
  import { keyboardStore } from '../stores'
  import AdvancedBuilder from './AdvancedBuilder.svelte'
  import KeyboardBasic from './KeyboardBasic.svelte'
  import LayerPicker from './LayerPicker.svelte'
  import MiniKey from './MiniKey.svelte'
  import IconBtn from './ui/IconBtn.svelte'

  interface Props {
    caps: DeviceCapabilities | undefined
    onpick: (action: KeyAction, step?: boolean) => void
    hidOnly?: boolean
    actionOnly?: boolean
    macroOnly?: boolean
    panel?: boolean
    binding?: KeyAction
    target?: string
  }

  const { caps, onpick, hidOnly = false, actionOnly = false, macroOnly = false, panel = false, binding, target }: Props = $props()

  const TABS = [
    { name: 'Basic', groups: ['Basic', 'Other'] },
    { name: 'Media', groups: ['Media'] },
    { name: 'Mouse', groups: ['Mouse'] },
    { name: 'System', groups: ['System'] },
    { name: 'Layer', groups: ['Layer'] },
    { name: 'Tap & Hold', groups: [] },
    { name: 'Modifiers', groups: [] },
    { name: 'Macros', groups: ['Macros'] },
    { name: 'Morse', groups: ['Morse'] },
    { name: 'One-shot', groups: ['One-shot'] },
    { name: 'Device', groups: ['Control', 'Wireless', 'Light'] },
  ] as const

  let group = $state<string>('Basic')
  let query = $state('')
  let role = $state<'tap' | 'hold'>('tap')
  let body: HTMLDivElement
  let scrollFrame: number | undefined

  const morseSlots = $derived(keyboardStore.config?.morses.length ?? 0)
  const groups = $derived.by(() => pickerGroups(actionCatalog(caps, catalog.hid, morseSlots))
    .map(g => ({ ...g, entries: g.entries.filter((entry) => {
      if (hidOnly) return entry.hid !== undefined
      if (!actionOnly && !macroOnly) return true
      const action = asAction(entry.action)
      return action !== null && !(macroOnly && typeof action === 'object' && 'TriggerMacro' in action)
    }) }))
    .filter(g => g.entries.length))
  const tabs = $derived(TABS.filter(tab => tab.groups.length
    ? groups.some(g => (tab.groups as readonly string[]).includes(g.name))
    : !hidOnly && (tab.name === 'Modifiers' || (!actionOnly && !macroOnly))))
  const currentAction = $derived(!panel && binding !== undefined ? JSON.stringify(binding) : undefined)
  const extra = $derived(basicExtras(groups))
  const needle = $derived(query.trim().toLowerCase().replace(/^(mo|df|pdf|tg|to|osl|loff|off)\s*(\d+)$/, '$1 $2').replace(/^off /, 'loff '))
  const building = $derived(group === 'Modifiers' || group === 'Tap & Hold')
  const searching = $derived(Boolean(needle) && !building)
  const current = $derived(TABS.find(t => t.name === group)?.groups ?? [])
  const search = $derived(indexPicker(groups))
  const shown = $derived.by<CatalogGroup[]>(() => {
    if (needle) return search(needle)
    return building ? groups : groups.filter(g => (current as readonly string[]).includes(g.name))
  })
  const presets = $derived.by(() => {
    const entries = shown.flatMap(g => g.entries)
    if (group !== 'Morse' || !keyboardStore.isDemo) return entries
    return entries.filter(({ action }) => typeof action === 'object' && 'Morse' in action && keyboardStore.config?.morses[action.Morse]?.actions.length)
  })
  const choices = $derived(categoryRows(group, groups))
  const layers = $derived(groups.find(g => g.name === 'Layer')?.entries ?? [])

  function resetScroll() {
    if (scrollFrame !== undefined) return
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined
      body.scrollTo(0, 0)
    })
  }

  function attachScroll(node: HTMLDivElement) {
    body = node
    return () => {
      if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
    }
  }

  // Keep the basic keys mounted but outside the focus and drag targets while filtering.
  function parkBasicKeys(node: HTMLElement) {
    const stored = document.createDocumentFragment()
    stored.append(...node.childNodes)
    return () => node.append(stored)
  }

  function selectGroup(name: string) {
    if (!name) return
    group = name
    query = ''
    role = 'tap'
    resetScroll()
  }

  function pickHid(code: HidKeyCode) {
    onpick({ Single: { Key: { Hid: code } } })
  }
</script>

{#snippet key(entry: CatalogEntry, label = pickerLabel(entry), width = pickerWidth(label))}
  <MiniKey
    {label}
    {width}
    height={32}
    current={currentAction !== undefined && currentAction === JSON.stringify(entry.action)}
    action={entry.action}
    title={entry.title ?? entry.label}
    onpick={() => onpick(entry.action)}
  />
{/snippet}

{#snippet rows(items: CatalogGroup[], compact = false)}
  <div class={['picker-groups', compact && 'picker-rows']}>
    {#each items as row (row.name)}
      <section class='picker-group'>
        <h3>{row.name}</h3>
        <div class='picker-key-row'>
          {#each row.entries as entry (entry.id)}
            {@render key(entry)}
          {/each}
        </div>
      </section>
    {/each}
  </div>
{/snippet}

<div class={['key-picker', panel && 'desktop-docked-picker']}>
  <div class='picker-header'>
    <RadioGroup.Root
      class='picker-tabs noscroll'
      onmousedown={event => event.preventDefault()}
      orientation='horizontal'
      aria-label='Key category'
      bind:value={() => searching ? '' : group, selectGroup}
    >
      {#each tabs as tab (tab.name)}
        <RadioGroup.Item class='desktop-tab' value={tab.name}>
          <span class='desktop-hover tab-face' {@attach !searching && group === tab.name ? revealActiveTab : undefined}>
            <span class='tab-caption' data-caption={tab.name}><span>{tab.name}</span></span>
          </span>
        </RadioGroup.Item>
      {/each}
    </RadioGroup.Root>

    <div class='picker-search'>
      <Icon icon='rmk:search' width={14} height={14} />
      <input
        type='search'
        placeholder={group === 'Tap & Hold' ? `Search ${role} actions` : 'Search keys'}
        aria-label={group === 'Tap & Hold' ? `Search ${role} actions` : 'Search keys'}
        bind:value={query}
        oninput={resetScroll}
      />
      {#if query}
        <IconBtn icon='lucide:x' title='Clear search' size={22} onclick={() => {
          query = ''
          resetScroll()
        }} />
      {/if}
    </div>
  </div>

  <div class='picker-scroll' {@attach attachScroll}>
    {#if catalog.hid.length && group === 'Basic'}
      <div class='picker-column' {@attach searching ? parkBasicKeys : undefined}>
        <KeyboardBasic onpick={pickHid} current={!panel && binding ? asHidKey(binding) : null} />
        {@render rows(extra, true)}
      </div>
    {/if}
    {#if catalog.hid.length === 0}
      <p class='picker-column text-xs text-muted-foreground'>Loading keycodes…</p>
    {:else if building}
      {#key group + (target ?? '')}
        <AdvancedBuilder kind={group === 'Modifiers' ? 'modifiers' : 'tap-hold'} groups={shown} query={needle} {binding} {onpick}
                         onslot={(next) => {
                           role = next
                           query = ''
                           resetScroll()
                         }} />
      {/key}
    {:else if group === 'One-shot' && !searching}
      <div class='picker-column one-shot-list'>
        {#each ['Left', 'Right'] as side (side)}
          <div class='one-shot-row'>
            <span>{side}</span>
            {#each shown.flatMap(g => g.entries).filter(entry => entry.id.startsWith(`OSM ${side[0]}`)) as entry (entry.id)}
              {@render key(entry, entry.id.slice(5).replace('Gui', 'GUI'), 56)}
            {/each}
          </div>
        {/each}
      </div>
    {:else if !searching && (group === 'Macros' || group === 'Morse')}
      <div class='picker-column preset-list'>
        {#each presets as entry (entry.id)}
          {@render key(entry)}
        {/each}
      </div>
    {:else if group === 'Layer' && !searching}
      <div class='picker-column'>
        <LayerPicker entries={layers} current={currentAction} draggable onpick={entry => onpick(entry.action)} />
      </div>
    {:else if searching || group !== 'Basic'}
      {#if shown.length === 0}
        <p class='picker-column text-xs text-muted-foreground'>
          {searching ? 'No matching keys.' : 'No keys available.'}
        </p>
      {:else}
        <div class={searching ? 'picker-results' : 'picker-column'}>
          {@render rows(searching ? shown : choices, searching)}
        </div>
      {/if}
    {/if}
  </div>
</div>
