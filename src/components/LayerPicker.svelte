<script lang='ts'>
  import type { CatalogEntry } from '../lib/keycatalog'
  import type { KeyAction } from '../rynk'
  import { MediaQuery } from 'svelte/reactivity'
  import { sameKeyAction } from '../lib/keycode'
  import { pickerWidth } from '../lib/picker-groups'
  import MiniKey from './MiniKey.svelte'
  import Segmented from './ui/Segmented.svelte'

  interface Props {
    entries: CatalogEntry[]
    current?: KeyAction
    momentary?: boolean
    draggable?: boolean
    onpick: (entry: CatalogEntry) => void
  }

  const { entries, current, momentary = false, draggable = false, onpick }: Props = $props()
  const commands = [
    { prefix: 'MO', name: 'Momentary layer' },
    { prefix: 'OSL', name: 'One-shot layer' },
    { prefix: 'TG', name: 'Toggle on/off' },
    { prefix: 'TO', name: 'Switch to layer' },
    { prefix: 'LOFF', name: 'Turn off layer' },
    { prefix: 'DF', name: 'Default layer' },
    { prefix: 'PDF', name: 'Persistent default' },
  ]
  const narrow = new MediaQuery('(max-width: 1040px)')
  const pageSize = 8
  let bank = $state(0)
  const rows = $derived(commands.map(({ prefix, name }) => ({
    name,
    keys: entries.filter(entry => entry.id.startsWith(`${prefix} `)),
  })).filter(row => row.keys.length))
  const count = $derived(rows[0]?.keys.length ?? 0)
  const banks = $derived(Array.from({ length: Math.ceil(count / pageSize) }, (_, i) => {
    const first = i * pageSize
    return { value: String(i), label: `${first}–${Math.min(first + pageSize, count) - 1}` }
  }))
  const start = $derived(Math.min(bank, Math.max(0, banks.length - 1)) * pageSize)
  const tri = $derived(entries.filter(entry => entry.id.startsWith('Tri')))
</script>

{#snippet key(entry: CatalogEntry, label: string, width: number)}
  <MiniKey
    {label}
    {width}
    height={28}
    {draggable}
    action={entry.action}
    current={current !== undefined && sameKeyAction(current, entry.action)}
    title={entry.title}
    onpick={() => onpick(entry)}
  />
{/snippet}

{#if banks.length > 1}
  <div class='layer-ranges'>
    {#if !momentary}Layers{/if}
    <Segmented items={banks} value={String(start / pageSize)} onchange={value => (bank = Number(value))} />
  </div>
{/if}
{#if momentary}
  <div class='picker-key-row'>
    {#each rows[0]?.keys.slice(start, start + pageSize) ?? [] as entry (entry.id)}
      {@render key(entry, entry.id.replace('MO ', 'Layer '), 64)}
    {/each}
  </div>
{:else}
  <div class='layer-matrix'>
    {#each rows as row (row.name)}
      <section class='picker-group'>
        <h3>{row.name}</h3>
        <div class='picker-key-row'>
          {#each row.keys.slice(start, start + pageSize) as entry (entry.id)}
            {@render key(entry, entry.id.replace('LOFF', 'Off'), narrow.current ? 51 : 56)}
          {/each}
        </div>
      </section>
    {/each}
    {#if tri.length}
      <section class='picker-group'>
        <h3>Tri-layer</h3>
        <div class='picker-key-row'>
          {#each tri as entry (entry.id)}
            {@const label = entry.id.replace('Tri', 'Tri ')}
            {@render key(entry, label, pickerWidth(label))}
          {/each}
        </div>
      </section>
    {/if}
  </div>
{/if}
