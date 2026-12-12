<script lang='ts'>
  import type { CatalogEntry, CatalogGroup } from '../lib/keycatalog'
  import type { DeviceCapabilities, HidKeyCode, KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { RadioGroup } from 'bits-ui'
  import { catalog } from '../lib/catalog.svelte'
  import { actionCatalog, asAction } from '../lib/keycatalog'
  import { basicExtras, pickerGroups } from '../lib/picker-groups'
  import { keyboardStore } from '../stores'
  import AdvancedBuilder from './AdvancedBuilder.svelte'
  import KeyboardBasic from './KeyboardBasic.svelte'
  import MiniKey from './MiniKey.svelte'
  import IconBtn from './ui/IconBtn.svelte'
  import Segmented from './ui/Segmented.svelte'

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

  const LAYER_ACTIONS = [
    { prefix: 'MO', name: 'Hold to switch' },
    { prefix: 'OSL', name: 'One-shot' },
    { prefix: 'TG', name: 'Toggle' },
    { prefix: 'TO', name: 'Switch to' },
    { prefix: 'LOFF', name: 'Turn off' },
    { prefix: 'DF', name: 'Set default' },
    { prefix: 'PDF', name: 'Save default' },
  ] as const

  let group = $state<string>('Basic')
  let query = $state('')
  let role = $state<'tap' | 'hold'>('tap')
  let bank = $state(0)
  let body: HTMLDivElement

  const groups = $derived.by(() => pickerGroups(actionCatalog(caps, catalog.hid, keyboardStore.config?.morses.length ?? 0))
    .map(g => ({ ...g, entries: g.entries.filter((entry) => {
      if (hidOnly) return entry.hid !== undefined
      if (!actionOnly && !macroOnly) return true
      const action = asAction(entry.action)
      return action !== null && !(macroOnly && typeof action === 'object' && 'TriggerMacro' in action)
    }) }))
    .filter(g => g.entries.length))
  const tabs = $derived(TABS.filter(tab => tab.groups.length
    ? groups.some(g => (tab.groups as readonly string[]).includes(g.name))
    : !hidOnly && !actionOnly && !macroOnly))
  const extra = $derived(basicExtras(groups))
  const needle = $derived(query.trim().toLowerCase())
  const building = $derived(group === 'Modifiers' || group === 'Tap & Hold')
  const searching = $derived(Boolean(needle) && !building)
  const current = $derived(TABS.find(t => t.name === group)?.groups ?? [])
  const shown = $derived.by<CatalogGroup[]>(() => {
    if (!needle && building) return groups
    return groups.filter(g => needle || (current as readonly string[]).includes(g.name)).map(g => ({
      name: g.name,
      entries: needle
        ? g.entries.filter(e => (`${e.label} ${e.title ?? ''} ${e.id}`).toLowerCase().includes(needle))
        : g.entries,
    })).filter(g => g.entries.length)
  })
  const count = $derived(caps?.num_layers ?? 0)
  const banks = $derived(Array.from({ length: Math.ceil(count / 8) }, (_, i) => {
    const first = i * 8
    return { value: i.toString(), label: `${first}–${Math.min(first + 7, count - 1)}` }
  }))
  const layers = $derived(groups.find(g => g.name === 'Layer')?.entries ?? [])

  function selectGroup(name: string) {
    if (!name) return
    group = name
    query = ''
    bank = 0
    role = 'tap'
    body?.scrollTo(0, 0)
  }

  function pickHid(code: HidKeyCode) {
    onpick({ Single: { Key: { Hid: code } } })
  }
</script>

{#snippet key(entry: CatalogEntry, label = entry.label)}
  <MiniKey
    {label}
    w={Math.max(1, Math.min(3.2, label.length * 0.2))}
    action={entry.action}
    title={entry.title ?? entry.label}
    onpick={() => onpick(entry.action)}
  />
{/snippet}

{#snippet rows(items: CatalogGroup[])}
  <div class='picker-groups'>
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

<div class={['flex min-h-0 w-full flex-col overflow-hidden', panel && `
  desktop-docked-picker
`]}>
  <div class='picker-header'>
    <RadioGroup.Root
      class='
        noscroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-0.5
      '
      orientation='horizontal'
      aria-label='Key category'
      bind:value={() => searching ? '' : group, selectGroup}
    >
      {#each tabs as tab (tab.name)}
        <RadioGroup.Item class='desktop-hover desktop-tab whitespace-nowrap' value={tab.name}>
          {tab.name}
        </RadioGroup.Item>
      {/each}
    </RadioGroup.Root>

    <div class='picker-search'>
      <Icon icon='lucide:search' width={14} height={14} />
      <input
        type='search'
        placeholder={group === 'Tap & Hold' ? `Search ${role} actions` : 'Search keys'}
        aria-label={group === 'Tap & Hold' ? `Search ${role} actions` : 'Search keys'}
        bind:value={query}
        oninput={() => body?.scrollTo(0, 0)}
      />
      {#if query}
        <IconBtn icon='lucide:x' title='Clear search' size={22} onclick={() => (query = '')} />
      {/if}
    </div>
  </div>

  <div class='picker-scroll' {@attach (node) => { body = node }}>
    {#if catalog.hid.length === 0}
      <p class='picker-column text-xs text-muted-foreground'>Loading keycodes…</p>
    {:else if building}
      {#key group + (target ?? '')}
        <AdvancedBuilder kind={group === 'Modifiers' ? 'modifiers' : 'tap-hold'} groups={shown} query={needle} {binding} {onpick}
                         onslot={(next) => {
                           role = next
                           query = ''
                           body?.scrollTo(0, 0)
                         }} />
      {/key}
    {:else if group === 'Basic' && !searching}
      <div class='picker-column'>
        <KeyboardBasic onpick={pickHid} />
        {@render rows(extra)}
      </div>
    {:else if group === 'Layer' && !searching}
      <div class='picker-column'>
        {#if banks.length > 1}
          <div class='
            mb-2 flex items-center gap-2 text-xs text-muted-foreground
          '>
            Layers
            <Segmented items={banks} value={String(bank)} height={25} onchange={v => (bank = Number(v))} />
          </div>
        {/if}
        <div class='picker-groups'>
          {#each LAYER_ACTIONS as action (action.prefix)}
            <section class='picker-group'>
              <h3>{action.name}</h3>
              <div class='picker-key-row'>
                {#each layers.filter(e => e.id.startsWith(`${action.prefix} `) && Math.floor(Number(e.id.slice(action.prefix.length + 1)) / 8) === bank) as entry (entry.id)}
                  {@render key(entry, action.prefix === 'LOFF' ? entry.id.replace('LOFF', 'Off') : entry.label)}
                {/each}
              </div>
            </section>
          {/each}
          <section class='picker-group'>
            <h3>Tri-layer</h3>
            <div class='picker-key-row'>
              {#each layers.filter(e => e.id.startsWith('Tri')) as entry (entry.id)}
                {@render key(entry)}
              {/each}
            </div>
          </section>
        </div>
      </div>
    {:else if shown.length === 0}
      <p class='picker-column text-xs text-muted-foreground'>
        {searching ? 'No matching keys.' : 'No keys available.'}
      </p>
    {:else}
      <div class='picker-column'>
        {@render rows(shown)}
      </div>
    {/if}
  </div>
</div>
