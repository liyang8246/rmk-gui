<script lang='ts'>
  import type { AutoMouseLayer } from '../rynk'
  import { tick } from 'svelte'
  import KeyGroupEditor from '../components/KeyGroupEditor.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import RadioGroup from '../components/ui/RadioGroup.svelte'
  import RadioItem from '../components/ui/RadioItem.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import { MAX_TIMEOUT_MS } from '../lib/auto-mouse'
  import { keyGroupRoom } from '../lib/key-groups'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const uid = $props.id()
  const NUMBERS = [
    { field: 'timeout_ms', label: 'Timeout', unit: 'ms', max: MAX_TIMEOUT_MS },
    { field: 'threshold', label: 'Motion threshold', unit: '', max: 65535 },
  ] as const

  let selected = $state(0)
  const caps = $derived(keyboardStore.device?.capabilities)
  const config = $derived(keyboardStore.config)
  const entries = $derived(config?.autoMouseLayers ?? [])
  const index = $derived(entries[selected] ? selected : 0)
  const entry = $derived(entries[index])
  const layers = $derived(Array.from({ length: caps?.num_layers ?? 0 }, (_, l) => ({ value: String(l), label: `Layer ${l}` })))
  const full = $derived(!config || !caps || !entry
    || entry.deactivate_except.keys.length >= caps.max_key_group_items
    || keyGroupRoom(config, caps) <= 0)

  function entryName({ device_id }: AutoMouseLayer) {
    if (device_id != null) return `Device ${device_id}`
    return entries.length > 1 ? 'Other devices' : 'Any device'
  }

  function update(patch: Partial<AutoMouseLayer>, input?: HTMLInputElement) {
    if (!entry) return
    void keyboardStore.setAutoMouseLayer(index, { ...entry, ...patch }).mapErr(async (e) => {
      toast.error(describeKeyboardError(e))
      await tick()
      if (input) input.value = input.defaultValue
    })
  }

  function setNumber(field: 'device_id' | typeof NUMBERS[number]['field'], input: HTMLInputElement) {
    const cleared = input.value === '' && !input.validity.badInput
    if (!input.validity.valid || (cleared && field !== 'device_id')) {
      input.value = input.defaultValue
      return
    }
    update({ [field]: cleared ? undefined : input.valueAsNumber }, input)
  }
</script>

{#snippet toggle(field: 'deactivate_on_key' | 'reset_timeout_on_key', label: string, current: AutoMouseLayer)}
  <button
    type='button'
    class='desktop-hover settings-row settings-switch-row'
    role='switch'
    aria-checked={current[field]}
    onclick={() => update({ [field]: !current[field] })}
  >
    <span>{label}</span>
    <span class='desktop-switch' aria-hidden='true'></span>
  </button>
{/snippet}

{#snippet fields(current: AutoMouseLayer)}
  {#if entries.length > 1}<h3>{entryName(current)}</h3>{/if}
  <FieldRow label='Layer'>
    <Select items={layers} value={String(current.target_layer)} label='Layer' onchange={l => update({ target_layer: Number(l) })} />
  </FieldRow>
  <FieldRow label='Pointing device' for='{uid}-device'>
    <input
      id='{uid}-device'
      class='desktop-number'
      type='number'
      min={0}
      max={255}
      step={1}
      placeholder={entries.length > 1 ? 'Other' : 'Any'}
      aria-label='Pointing device'
      defaultValue={current.device_id ?? ''}
      value={current.device_id ?? ''}
      onchange={e => setNumber('device_id', e.currentTarget)}
    />
    <span class='w-5'></span>
  </FieldRow>
  {#each NUMBERS as { field, label, unit, max } (field)}
    <FieldRow {label} for='{uid}-{field}'>
      <input
        id='{uid}-{field}'
        class='desktop-number'
        type='number'
        min={1}
        {max}
        step={1}
        aria-label={label}
        defaultValue={current[field]}
        value={current[field]}
        onchange={e => setNumber(field, e.currentTarget)}
      />
      <span class='w-5 text-xs text-muted-foreground'>{unit}</span>
    </FieldRow>
  {/each}
  {@render toggle('reset_timeout_on_key', 'Key presses extend the timeout', current)}
  {@render toggle('deactivate_on_key', 'Leave the layer on key press', current)}
  {#if current.deactivate_on_key || current.deactivate_except.keys.length}
    <div class='settings-row key-group-field'>
      <span>Keys that keep the layer</span>
      <KeyGroupEditor
        group={current.deactivate_except}
        title='Keys that keep the layer'
        subtitle={entryName(current)}
        {full}
        onchange={deactivate_except => update({ deactivate_except })}
      />
    </div>
  {/if}
{/snippet}

<ScreenScroll title='Auto mouse' narrow>
  {#if !entry}
    <EmptyCard>Auto mouse is not set up on this keyboard.</EmptyCard>
  {:else if entries.length > 1}
    <div class='profile-layout'>
      <RadioGroup
        class='profile-list'
        orientation='vertical'
        aria-label='Pointing devices'
        bind:value={() => String(index), value => (selected = Number(value))}
      >
        {#each entries as item, i (i)}
          <RadioItem class='desktop-tab' value={String(i)}>
            <span class='desktop-hover tab-face'>{entryName(item)}</span>
          </RadioItem>
        {/each}
      </RadioGroup>
      <div class='profile-fields'>{@render fields(entry)}</div>
    </div>
  {:else}
    <section>{@render fields(entry)}</section>
  {/if}
</ScreenScroll>
