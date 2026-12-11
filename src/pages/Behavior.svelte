<script lang='ts'>
  import type { MorseProfile } from '../rynk'
  import type { NumericBehaviorField } from '../stores'
  import { RadioGroup } from 'bits-ui'
  import MorseProfileFields from '../components/MorseProfileFields.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import { referencedProfileIds } from '../lib/morse-profiles'
  import { screens } from '../lib/screens.svelte'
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
  const morses = $derived(keyboardStore.config?.morses ?? [])
  const profileIds = $derived(referencedProfileIds(keyboardStore.config))
  const slot = $derived(screens.profileView.startsWith('morse:') ? Number(screens.profileView.slice(6)) : null)
  const id = $derived(screens.profileView.startsWith('profile:') ? Number(screens.profileView.slice(8)) : null)
  const compiled = $derived(id !== null && profileIds.includes(id))
  const view = $derived(compiled || slot !== null ? screens.profileView : 'default')
  const entries = $derived(morses.map((morse, index) => ({ morse, index }))
    .filter(entry => entry.morse.actions.length > 0 || entry.index === slot))
  const selected = $derived(slot === null ? undefined : morses[slot])
  const profile = $derived(selected?.profile ?? behavior?.morse_default_profile)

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

  function updateProfile(patch: Partial<MorseProfile>) {
    if (slot !== null && selected) {
      void keyboardStore.setMorse(slot, { ...selected, profile: { ...selected.profile, ...patch } })
        .mapErr(e => toast.error(describeKeyboardError(e)))
    }
    else if (behavior) {
      void keyboardStore.setBehavior({ ...behavior, morse_default_profile: { ...behavior.morse_default_profile, ...patch } })
        .mapErr(e => toast.error(describeKeyboardError(e)))
    }
  }
</script>

<ScreenScroll title='Behavior'>
  {#if profile}
    <section class='mb-6'>
      <h2 class='mb-3 text-sm font-medium'>Morse Profiles</h2>
      <div class='profile-layout'>
        <RadioGroup.Root
          class='flex flex-col gap-1 p-0.5'
          orientation='vertical'
          aria-label='Morse Profiles'
          bind:value={() => view, value => (screens.profileView = value as typeof view)}
        >
          <RadioGroup.Item class='desktop-hover desktop-tab' value='default'>Default</RadioGroup.Item>
          {#each profileIds as profileId (profileId)}
            <RadioGroup.Item class='desktop-hover desktop-tab' value={`profile:${profileId}`}>
              Profile {profileId}
            </RadioGroup.Item>
          {/each}
          {#each entries as entry (entry.index)}
            <RadioGroup.Item class='desktop-hover desktop-tab' value={`morse:${entry.index}`}>
              Morse {entry.index}
            </RadioGroup.Item>
          {/each}
        </RadioGroup.Root>
        <div class='min-w-0 border-l border-border pl-4'>
          {#if compiled}
            <h3 class='mb-2 text-[13px] font-medium'>Profile {id}</h3>
            <p class='text-xs text-muted-foreground'>Parameters are configured in firmware.</p>
          {:else}
            <h3 class='mb-2 text-[13px] font-medium'>{selected ? `Morse ${slot}` : 'Default'}</h3>
            <MorseProfileFields {profile} onchange={updateProfile} />
          {/if}
        </div>
      </div>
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
</ScreenScroll>
