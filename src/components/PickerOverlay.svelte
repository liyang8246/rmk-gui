<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { ProfileView } from '../lib/screens.svelte'
  import type { DeviceCapabilities, KeyAction } from '../rynk'
  import { tick } from 'svelte'
  import { pickerBindingLabel } from '../lib/legend'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import KeycodeSelect from './KeycodeSelect.svelte'
  import MorseProfiles from './MorseProfiles.svelte'
  import Overlay from './ui/Overlay.svelte'

  interface Props {
    target: unknown
    title: string
    subtitle: string
    caps?: DeviceCapabilities
    binding?: KeyAction
    pickerTarget?: string
    showCurrent?: boolean
    trigger?: boolean
    actionOnly?: boolean
    macroOnly?: boolean
    header?: Snippet
    onremove?: () => void
    onpick: (action: KeyAction) => void | false
    onclose: () => void
  }

  const {
    target,
    title,
    subtitle,
    caps,
    binding,
    pickerTarget,
    showCurrent = true,
    trigger = false,
    actionOnly,
    macroOnly,
    header,
    onremove,
    onpick,
    onclose,
  }: Props = $props()

  let profilesTarget = $state<unknown>(undefined)
  let pickerEl: HTMLElement | null = null
  const managingProfiles = $derived(profilesTarget !== undefined && profilesTarget === target)

  function openProfiles(view: ProfileView) {
    screens.profileView = view
    profilesTarget = target
  }

  async function closeProfiles() {
    profilesTarget = undefined
    await tick()
    if (managingProfiles) return
    const focusable = pickerEl?.querySelector<HTMLElement>('.profile-select')
      ?? pickerEl?.querySelector<HTMLElement>('.picker-tabs [aria-checked="true"]')
    focusable?.focus({ preventScroll: true })
  }

  function attachPicker(node: HTMLElement) {
    pickerEl = node
    return () => {
      if (pickerEl === node) pickerEl = null
    }
  }

  function focusProfiles(node: HTMLElement) {
    const focusable = node.querySelector<HTMLElement>('[aria-checked="true"]')
      ?? node.closest('.desktop-dialog')?.querySelector<HTMLElement>('.dialog-header button')
    focusable?.focus({ preventScroll: true })
  }
</script>

<!-- A second pick can start while the previous dialog is still fading out. -->
{#key target}
  <Overlay
    title={managingProfiles ? 'Morse profiles' : title}
    subtitle={managingProfiles ? undefined : subtitle}
    onback={managingProfiles ? () => void closeProfiles() : undefined}
    onremove={managingProfiles ? undefined : onremove}
    onclose={() => {
      if (profilesTarget === target) profilesTarget = undefined
      onclose()
    }}
    current={managingProfiles || !showCurrent ? undefined : binding ? pickerBindingLabel(binding, caps) : undefined}
  >
    {#snippet children(close)}
      <div
        class={[
          'dialog-content',
          header && 'flex-col',
          managingProfiles && 'hidden',
        ]}
        {@attach attachPicker}
      >
        {@render header?.()}
        <KeycodeSelect
          {binding}
          target={pickerTarget}
          {trigger}
          {actionOnly}
          {macroOnly}
          onmanageprofile={openProfiles}
          onpick={(action) => {
            if (trigger && (action === 'No' || action === 'Transparent')) {
              toast.warning('Choose a key action for the trigger')
              return
            }
            if (onpick(action) !== false) close()
          }}
        />
      </div>
      {#if managingProfiles}
        <div class='dialog-profiles' {@attach focusProfiles}>
          <MorseProfiles />
        </div>
      {/if}
    {/snippet}
  </Overlay>
{/key}
