<script lang='ts'>
  import type { MorseMode, MorseProfile } from '../rynk'
  import Icon from '@iconify/svelte'
  import FieldRow from './ui/FieldRow.svelte'
  import Select from './ui/Select.svelte'

  interface Props {
    profile: MorseProfile
    onchange: (patch: Partial<MorseProfile>) => void
  }

  const { profile, onchange }: Props = $props()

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
    { field: 'hold_timeout_ms', label: 'Hold timeout', hint: 'Held longer counts as a hold.' },
    { field: 'gap_timeout_ms', label: 'Gap timeout', hint: 'A longer pause ends the sequence.' },
    { field: 'quick_tap_timeout_ms', label: 'Quick tap', hint: 'Retapping within this repeats the tap.' },
  ] as const

  function triValue(v: boolean | undefined): string {
    return v === undefined ? 'default' : v ? 'on' : 'off'
  }

  function triSet(v: string): boolean | undefined {
    return v === 'default' ? undefined : v === 'on'
  }

  function timeout(field: typeof TIMEOUTS[number]['field'], raw: string) {
    onchange({ [field]: raw === '' ? undefined : Math.max(0, Math.min(8191, Number(raw) || 0)) })
  }
</script>

{#snippet timing(t: typeof TIMEOUTS[number])}
  <FieldRow label={t.label}>
    <input
      class='desktop-number'
      type='number'
      min='0'
      max='8191'
      placeholder='Default'
      aria-label={t.label}
      value={profile[t.field] ?? ''}
      onchange={e => timeout(t.field, e.currentTarget.value)}
    />
    <span class='text-xs text-muted-foreground'>ms</span>
  </FieldRow>
{/snippet}
{@render timing(TIMEOUTS[0])}
<FieldRow label='Decision mode'>
  <Select
    items={MODES}
    value={profile.mode ?? 'default'}
    label='Decision mode'
    onchange={v => onchange({ mode: v === 'default' ? undefined : v as MorseMode })}
  />
</FieldRow>
{@render timing(TIMEOUTS[1])}
<details class='profile-advanced'>
  <summary><Icon icon='rmk:chevron-right' width={13} />Advanced</summary>
  {@render timing(TIMEOUTS[2])}
  <FieldRow label='Unilateral tap'>
    <Select
      items={TRI}
      value={triValue(profile.unilateral_tap)}
      label='Unilateral tap'
      onchange={v => onchange({ unilateral_tap: triSet(v) })}
    />
  </FieldRow>
  <FieldRow label='Flow tap'>
    <Select
      items={TRI}
      value={triValue(profile.enable_flow_tap)}
      label='Flow tap'
      onchange={v => onchange({ enable_flow_tap: triSet(v) })}
    />
  </FieldRow>
</details>
