<script lang='ts'>
  import type { NumericBehaviorField } from '../stores'
  import Icon from '@iconify/svelte'
  import MorseProfiles from '../components/MorseProfiles.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const SETTINGS = [
    { field: 'tap_interval_ms', label: 'Tap interval' },
    { field: 'tap_capslock_interval_ms', label: 'Caps Lock tap interval' },
    { field: 'combo_timeout_ms', label: 'Combo term' },
    { field: 'oneshot_timeout_ms', label: 'One-shot timeout' },
    { field: 'morse_prior_idle_time_ms', label: 'Flow tap window' },
  ] satisfies { field: NumericBehaviorField, label: string }[]

  const behavior = $derived(keyboardStore.config?.behavior)

  function update(field: NumericBehaviorField, input: HTMLInputElement) {
    if (!behavior) return
    if (!input.validity.valid || input.value === '') {
      input.value = String(behavior[field])
      return
    }
    void keyboardStore
      .setBehavior({ ...behavior, [field]: input.valueAsNumber })
      .mapErr(e => toast.error(describeKeyboardError(e)))
  }
</script>

<ScreenScroll title='Behavior'>
  {#if behavior?.morse_default_profile}
    <section class='profiles-section'>
      <header class='section-heading'><h2>Morse Profiles</h2></header>
      <MorseProfiles />
    </section>
  {/if}

  <section>
    <h2 class='mb-2 text-sm font-medium'>Keyboard timing</h2>
    {#each SETTINGS as setting (setting.field)}
      <FieldRow label={setting.label}>
        <input
          class='desktop-number'
          type='number'
          min={0}
          max={65535}
          step={1}
          aria-label={setting.label}
          value={behavior?.[setting.field] ?? ''}
          disabled={!behavior}
          onchange={event => update(setting.field, event.currentTarget)}
        />
        <span class='text-xs text-muted-foreground'>ms</span>
      </FieldRow>
    {/each}
  </section>
  <details class='profile-advanced firmware-availability'>
    <summary><Icon icon='rmk:chevron-right' width={13} />Keyboard limits</summary>
    <FieldRow label='One-shot retap to hold'><span class='readout'>Unavailable</span></FieldRow>
    <FieldRow label='Mouse cursor speed'><span class='readout'>Fixed</span></FieldRow>
  </details>
</ScreenScroll>
