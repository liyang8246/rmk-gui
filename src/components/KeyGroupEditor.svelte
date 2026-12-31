<script lang='ts'>
  import type { Action, KeyAction, KeyGroup, KeyGroupItem } from '../rynk'
  import { KEY_GROUPS, sameGroupItem } from '../lib/key-groups'
  import { asAction } from '../lib/keycatalog'
  import { renderVariants } from '../lib/layout'
  import { ruleLegend } from '../lib/legend'
  import { toast } from '../lib/toast.svelte'
  import { keyboardStore } from '../stores'
  import Board from './Board.svelte'
  import PickerOverlay from './PickerOverlay.svelte'
  import Button from './ui/Button.svelte'
  import KeyChip from './ui/KeyChip.svelte'
  import Overlay from './ui/Overlay.svelte'
  import ToggleChip from './ui/ToggleChip.svelte'

  interface Props {
    group: KeyGroup
    title: string
    subtitle: string
    full: boolean
    onchange: (group: KeyGroup) => void
  }

  const { group, title, subtitle, full, onchange }: Props = $props()

  let adding = $state<'action' | 'position' | null>(null)
  const caps = $derived(keyboardStore.device?.capabilities)
  const layout = $derived(keyboardStore.device?.layout)
  const variants = $derived(renderVariants(layout, caps))
  const variant = $derived(variants[layout?.default_variant ?? 0] ?? variants[0])
  const base = $derived(keyboardStore.config?.keymap[0] ?? [])
  const positions = $derived(new Set(group.keys.flatMap(item => 'Pos' in item ? [`${item.Pos.row},${item.Pos.col}`] : [])))
  const fullHint = $derived(full ? 'This keyboard has no room for more keys.' : undefined)

  function chip(item: KeyGroupItem) {
    if ('Action' in item) return ruleLegend({ Single: item.Action }, caps)
    const { row, col } = item.Pos
    return {
      label: ruleLegend(base[row]?.[col] ?? 'No', caps).label || 'Key',
      detail: `Row ${row} · Col ${col}`,
      description: `Key at row ${row}, column ${col}`,
    }
  }

  function toggle(item: KeyGroupItem) {
    const keys = group.keys.filter(existing => !sameGroupItem(existing, item))
    onchange({ ...group, keys: keys.length < group.keys.length ? keys : [...keys, item] })
  }

  function addAction(picked: KeyAction) {
    const action: Action | null = asAction(picked)
    if (action === null || action === 'No') {
      toast.warning('Choose a key')
      return false
    }
    if (!group.keys.some(item => sameGroupItem(item, { Action: action }))) toggle({ Action: action })
  }
</script>

<div class='key-group'>
  <div class='key-group-row' role='group' aria-label='{title} types'>
    {#each KEY_GROUPS as [name, label] (name)}
      <ToggleChip
        pressed={group.builtin[name]}
        onclick={() => onchange({ ...group, builtin: { ...group.builtin, [name]: !group.builtin[name] } })}
      >{label}</ToggleChip>
    {/each}
  </div>
  <div class='key-group-row'>
    {#each group.keys as item, i (i)}
      {@const legend = chip(item)}
      <KeyChip {...legend} readonly onremove={() => toggle(item)} removeTitle='Remove {legend.description}' />
    {/each}
    <span class='inline-flex' data-picker-origin={adding === 'action' || undefined}>
      <Button size='sm' disabled={full} title={fullHint} onclick={() => (adding = 'action')}>Add key</Button>
    </span>
    {#if variant}
      <span class='inline-flex' data-picker-origin={adding === 'position' || undefined}>
        <Button size='sm' disabled={full && !positions.size} title={fullHint} onclick={() => (adding = 'position')}>Choose positions</Button>
      </span>
    {/if}
  </div>
</div>

{#if adding === 'action'}
  <PickerOverlay
    {caps}
    target={adding}
    actionOnly
    {title}
    {subtitle}
    onpick={addAction}
    onclose={() => (adding = null)}
  />
{:else if adding === 'position' && variant}
  <Overlay {title} {subtitle} onclose={() => (adding = null)}>
    <Board
      {variant}
      {caps}
      layer={base}
      selected={null}
      pressed={positions}
      onselect={(row, col) => toggle({ Pos: { row, col } })}
      onassign={() => {}}
    />
  </Overlay>
{/if}
