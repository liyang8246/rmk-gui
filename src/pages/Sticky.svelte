<script lang='ts'>
  import type { StickyOnKeyReleaseMode, StickyProfile } from '../rynk'
  import KeyGroupEditor from '../components/KeyGroupEditor.svelte'
  import EmptyCard from '../components/ui/EmptyCard.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import RadioGroup from '../components/ui/RadioGroup.svelte'
  import RadioItem from '../components/ui/RadioItem.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import { DEFAULT_STICKY_PROFILE } from '../lib/action-eq'
  import { configBindings } from '../lib/bindings'
  import { keyGroupRoom } from '../lib/key-groups'
  import { keyActionLabel } from '../lib/keycode'
  import { screens } from '../lib/screens.svelte'
  import { RELEASE_MODES, stickyProfile } from '../lib/sticky'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  const uid = $props.id()
  const TIMEOUTS = [
    { field: 'wait_timeout_ms', label: 'Wait timeout' },
    { field: 'hold_timeout_ms', label: 'Hold timeout' },
  ] as const

  const caps = $derived(keyboardStore.device?.capabilities)
  const config = $derived(keyboardStore.config)
  const id = $derived(config?.stickyProfiles[screens.stickyProfile] ? screens.stickyProfile : DEFAULT_STICKY_PROFILE)
  const profile = $derived(config ? stickyProfile(config, id) : undefined)
  const name = $derived(id === DEFAULT_STICKY_PROFILE ? 'Default' : `Profile ${id}`)
  const full = $derived(!config || !caps || !profile
    || profile.ignore.keys.length >= caps.max_key_group_items
    || keyGroupRoom(config, caps) <= 0)
  const users = $derived.by(() => {
    if (!config) return []
    return [...configBindings(config)].flatMap(([action, location]) => {
      if (typeof action !== 'object' || !('Sticky' in action)) return []
      // The keyboard uses the default profile when a key names one it does not have.
      const used = config.stickyProfiles[action.Sticky[1]] ? action.Sticky[1] : DEFAULT_STICKY_PROFILE
      return used === id ? [`${location} · ${keyActionLabel(action).main}`] : []
    })
  })

  function update(patch: Partial<StickyProfile>) {
    if (!profile) return
    void keyboardStore.setStickyProfile(id, { ...profile, ...patch }).mapErr(e => toast.error(describeKeyboardError(e)))
  }

  function setTimeoutField(field: typeof TIMEOUTS[number]['field'], input: HTMLInputElement) {
    if (!input.validity.valid || input.value === '') {
      input.value = String(profile?.[field] ?? '')
      return
    }
    update({ [field]: input.valueAsNumber })
  }
</script>

{#snippet fields(current: StickyProfile)}
  {#if config?.stickyProfiles.length}<h3>{name}</h3>{/if}
  <FieldRow label='Release'>
    <Select
      items={[...RELEASE_MODES]}
      value={current.release_on.key}
      label='Release'
      onchange={key => update({ release_on: { ...current.release_on, key: key as StickyOnKeyReleaseMode } })}
    />
  </FieldRow>
  <button
    type='button'
    class='desktop-hover settings-row settings-switch-row'
    role='switch'
    aria-checked={current.release_on.layer_change}
    onclick={() => update({ release_on: { ...current.release_on, layer_change: !current.release_on.layer_change } })}
  >
    <span>Release on layer change</span>
    <span class='desktop-switch' aria-hidden='true'></span>
  </button>
  {#each TIMEOUTS as { field, label } (field)}
    <FieldRow {label} for='{uid}-{field}'>
      <input
        id='{uid}-{field}'
        class='desktop-number'
        type='number'
        min={0}
        max={65535}
        step={1}
        aria-label={label}
        value={current[field]}
        onchange={e => setTimeoutField(field, e.currentTarget)}
      />
      <span class='w-5 text-xs text-muted-foreground'>{current[field] ? 'ms' : 'Off'}</span>
    </FieldRow>
  {/each}
  <div class='settings-row key-group-field'>
    <span>Ignored keys</span>
    <KeyGroupEditor
      group={current.ignore}
      title='Ignored keys'
      subtitle={name}
      {full}
      onchange={ignore => update({ ignore })}
    />
  </div>
  {#if users.length}
    <p class='profile-usages'><span>Used by</span>{users.join(' · ')}</p>
  {/if}
{/snippet}

<ScreenScroll title='Sticky keys' narrow>
  {#if !config || !profile}
    <EmptyCard>Sticky keys are unavailable on this keyboard.</EmptyCard>
  {:else if config.stickyProfiles.length}
    <div class='profile-layout'>
      <RadioGroup
        class='profile-list'
        orientation='vertical'
        aria-label='Sticky profiles'
        bind:value={() => String(id), value => (screens.stickyProfile = Number(value))}
      >
        {#each [DEFAULT_STICKY_PROFILE, ...config.stickyProfiles.keys()] as item (item)}
          <RadioItem class='desktop-tab' value={String(item)}>
            <span class='desktop-hover tab-face'>{item === DEFAULT_STICKY_PROFILE ? 'Default' : `Profile ${item}`}</span>
          </RadioItem>
        {/each}
      </RadioGroup>
      <div class='profile-fields'>{@render fields(profile)}</div>
    </div>
  {:else}
    <section>{@render fields(profile)}</section>
  {/if}
</ScreenScroll>
