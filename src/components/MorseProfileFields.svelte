<script lang='ts'>
  import type { MorseMode, MorseProfile } from '../rynk'
  import FieldRow from './ui/FieldRow.svelte'
  import Icon from './ui/Icon.svelte'
  import Select from './ui/Select.svelte'

  interface Props {
    profile: MorseProfile
    defaults?: MorseProfile
    onchange: (patch: Partial<MorseProfile>) => void
  }

  const { profile, defaults, onchange }: Props = $props()
  const baseId = $props.id()

  const TRI = [
    { value: 'default', label: 'Default' },
    { value: 'on', label: 'On' },
    { value: 'off', label: 'Off' },
  ]

  const MODES = [
    { value: 'default', label: 'Default' },
    { value: 'PermissiveHold', label: 'Permissive hold' },
    { value: 'HoldOnOtherPress', label: 'Hold on other press' },
    { value: 'Normal', label: 'Normal' },
  ]

  const TIMEOUTS = [
    { field: 'hold_timeout_ms', label: 'Hold timeout' },
    { field: 'gap_timeout_ms', label: 'Gap timeout' },
    { field: 'quick_tap_timeout_ms', label: 'Quick tap' },
  ] as const

  function triValue(v: boolean | undefined): string {
    return v === undefined ? 'default' : v ? 'on' : 'off'
  }

  function triSet(v: string): boolean | undefined {
    return v === 'default' ? undefined : v === 'on'
  }

  function timeout(field: typeof TIMEOUTS[number]['field'], input: HTMLInputElement) {
    if (!input.validity.valid) {
      input.value = String(profile[field] ?? defaults?.[field] ?? '')
      return
    }
    const value = input.value === '' ? undefined : input.valueAsNumber
    if (value === undefined) input.value = String(defaults?.[field] ?? '')
    onchange({ [field]: value })
  }
</script>

{#snippet source(field: keyof MorseProfile, label: string)}
  {#if defaults}
    <span class='profile-source'>
      {#if profile[field] != null}
        <button
          type='button'
          aria-label='Use default for {label}'
          onclick={() => onchange({ [field]: undefined })}
        >Use default</button>
      {:else if defaults[field] != null}
        Default
      {/if}
    </span>
  {/if}
{/snippet}

{#snippet timing(t: typeof TIMEOUTS[number])}
  {@const id = `${baseId}-${t.field}`}
  <FieldRow label={t.label} for={id}>
    {@render source(t.field, t.label)}
    <input
      {id}
      class='desktop-number'
      type='number'
      min={t.field === 'quick_tap_timeout_ms' ? 0 : 1}
      max='8191'
      placeholder='Default'
      aria-label={t.label}
      value={profile[t.field] ?? defaults?.[t.field] ?? ''}
      onchange={e => timeout(t.field, e.currentTarget)}
    />
    <span class='text-xs text-muted-foreground'>ms</span>
  </FieldRow>
{/snippet}
{@render timing(TIMEOUTS[0])}
<FieldRow label='Decision mode'>
  {@render source('mode', 'Decision mode')}
  <Select
    items={MODES}
    value={profile.mode ?? defaults?.mode ?? 'default'}
    label='Decision mode'
    onchange={v => onchange({ mode: v === 'default' ? undefined : v as MorseMode })}
  />
</FieldRow>
{@render timing(TIMEOUTS[1])}
<details class='profile-advanced'>
  <summary><Icon icon='rmk:chevron-right' width={13} />Advanced</summary>
  {@render timing(TIMEOUTS[2])}
  <FieldRow label='Unilateral tap'>
    {@render source('unilateral_tap', 'Unilateral tap')}
    <Select
      items={TRI}
      value={triValue(profile.unilateral_tap ?? defaults?.unilateral_tap)}
      label='Unilateral tap'
      onchange={v => onchange({ unilateral_tap: triSet(v) })}
    />
  </FieldRow>
  <FieldRow label='Flow tap'>
    {@render source('enable_flow_tap', 'Flow tap')}
    <Select
      items={TRI}
      value={triValue(profile.enable_flow_tap ?? defaults?.enable_flow_tap)}
      label='Flow tap'
      onchange={v => onchange({ enable_flow_tap: triSet(v) })}
    />
  </FieldRow>
</details>
