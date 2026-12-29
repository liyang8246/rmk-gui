<script lang='ts'>
  import type { KeyAction, MorseProfile } from '../rynk'
  import { capLegend } from '../lib/legend'
  import { DEFAULT_PROFILE } from '../lib/morse-profiles'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { emptyMorse } from '../stores/keyboard/slots'
  import MorseProfileFields from './MorseProfileFields.svelte'
  import RadioGroup from './ui/RadioGroup.svelte'
  import RadioItem from './ui/RadioItem.svelte'

  const behavior = $derived(keyboardStore.config?.behavior)
  const morses = $derived(keyboardStore.config?.morses ?? [])
  const slot = $derived(screens.profileView.startsWith('morse:') ? Number(screens.profileView.slice(6)) : null)
  const id = $derived(screens.profileView.startsWith('profile:') ? Number(screens.profileView.slice(8)) : null)
  const unverified = $derived(id !== null && !keyboardStore.tapHoldProfileIds.includes(id))
  const profileIds = $derived(unverified ? [...keyboardStore.tapHoldProfileIds, id] : keyboardStore.tapHoldProfileIds)
  const entries = $derived(morses.map((morse, index) => ({ morse, index }))
    .filter(entry => entry.morse.actions.length > 0 || entry.index === slot))
  const selected = $derived(slot === null ? undefined : morses[slot])
  const profile = $derived(selected?.profile ?? behavior?.morse_default_profile)

  const references = $derived.by(() => {
    const users: string[] = []
    const possible: string[] = []
    const target = id ?? DEFAULT_PROFILE
    const config = keyboardStore.config
    if (slot !== null || !config) return { users, hint: undefined }
    function add(action: KeyAction, location: string) {
      if (typeof action !== 'object' || !('TapHold' in action)) return
      const direct = action.TapHold[2] === target
      if (!direct && target !== DEFAULT_PROFILE) return
      const label = `${location} · ${capLegend(action, keyboardStore.device?.capabilities).main}`
      if (direct) users.push(label)
      else possible.push(`${label} (Profile ${action.TapHold[2]})`)
    }
    config.keymap.forEach((rows, layer) => {
      for (const row of rows) row.forEach(action => add(action, `Layer ${layer}`))
    })
    config.encoders.forEach((layers, encoder) => layers.forEach((binding, layer) => {
      add(binding.clockwise, `Encoder ${encoder} CW · Layer ${layer}`)
      add(binding.counter_clockwise, `Encoder ${encoder} CCW · Layer ${layer}`)
    }))
    config.combos.forEach((combo, i) => add(combo.output, `Combo ${i}`))
    config.forks.forEach((fork, i) => {
      add(fork.positive_output, `Fork ${i} matched`)
      add(fork.negative_output, `Fork ${i} otherwise`)
    })
    if (target === DEFAULT_PROFILE) {
      const fields = Object.keys(emptyMorse().profile) as (keyof MorseProfile)[]
      for (const { morse, index } of entries) {
        if (fields.some(key => morse.profile[key] == null))
          users.push(`Morse ${index}`)
      }
    }
    const hint = possible.length
      ? `These keys may also inherit individual defaults. The keyboard does not report which fields they override. ${possible.join(' · ')}`
      : undefined
    return { users, hint }
  })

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

{#if profile}
  <div class='profile-layout'>
    <RadioGroup
      class='profile-list'
      orientation='vertical'
      aria-label='Morse profiles'
      bind:value={() => screens.profileView, value => (screens.profileView = value as typeof screens.profileView)}
    >
      <RadioItem class='desktop-tab' value='default'><span class='
        desktop-hover tab-face
      '>Default</span></RadioItem>
      {#each entries as entry (entry.index)}
        <RadioItem class='desktop-tab profile-child' value={`morse:${entry.index}`}>
          <span class='desktop-hover tab-face'>Morse {entry.index}</span>
        </RadioItem>
      {/each}
      {#if profileIds.length > 0}
        <div class='profile-divider' role='separator'></div>
        {#each profileIds as profileId (profileId)}
          <RadioItem class='desktop-tab' value={`profile:${profileId}`}>
            <span class='desktop-hover tab-face'>Profile {profileId}</span>
          </RadioItem>
        {/each}
      {/if}
    </RadioGroup>
    <div class='profile-fields'>
      {#if id !== null}
        <h3 class='mb-2 text-[13px] font-medium'>Profile {id}</h3>
        <p class='text-xs text-muted-foreground'>
          {unverified ? 'Unverified profile. The keyboard may use default timing.' : 'This profile is read-only.'}
        </p>
      {:else}
        <h3 class='mb-2 text-[13px] font-medium' title={references.hint}>
          {selected ? `Morse ${slot}` : 'Default'}
        </h3>
        <MorseProfileFields {profile} defaults={selected ? behavior?.morse_default_profile : undefined} onchange={updateProfile} />
      {/if}
      {#if references.users.length}
        <p class='profile-usages' title={references.hint}><span>Used by</span>{references.users.join(' · ')}</p>
      {/if}
    </div>
  </div>
{:else}
  <p>Profiles are unavailable on this keyboard.</p>
{/if}
