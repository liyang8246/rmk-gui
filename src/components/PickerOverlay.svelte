<script lang='ts'>
  import type { ProfileView } from '../lib/screens.svelte'
  import type { DeviceCapabilities, KeyAction } from '../rynk'
  import { pickerBindingLabel } from '../lib/legend'
  import { screens } from '../lib/screens.svelte'
  import KeycodeSelect from './KeycodeSelect.svelte'
  import MorseProfiles from './MorseProfiles.svelte'
  import Overlay from './ui/Overlay.svelte'

  interface Props {
    target: object
    title: string
    subtitle: string
    caps?: DeviceCapabilities
    binding?: KeyAction
    actionOnly?: boolean
    macroOnly?: boolean
    onremove?: () => void
    onpick: (action: KeyAction) => void | false
    onclose: () => void
  }

  const { target, title, subtitle, caps, binding, actionOnly, macroOnly, onremove, onpick, onclose }: Props = $props()
  let managingProfiles = $state(false)

  function openProfiles(view: ProfileView) {
    screens.profileView = view
    managingProfiles = true
  }
</script>

<!-- A second pick can start while the previous dialog is still fading out. -->
{#key target}
  <Overlay
    title={managingProfiles ? 'Morse profiles' : title}
    subtitle={managingProfiles ? undefined : subtitle}
    onback={managingProfiles ? () => (managingProfiles = false) : undefined}
    onremove={managingProfiles ? undefined : onremove}
    onclose={() => {
      managingProfiles = false
      onclose()
    }}
    current={managingProfiles ? undefined : binding ? pickerBindingLabel(binding, caps) : undefined}
  >
    {#snippet children(close)}
      <div class={['dialog-content', managingProfiles && 'hidden']}>
        <KeycodeSelect
          {binding}
          {actionOnly}
          {macroOnly}
          onmanageprofile={openProfiles}
          onpick={(action) => {
            if (onpick(action) !== false) close()
          }}
        />
      </div>
      {#if managingProfiles}
        <div class='dialog-profiles'>
          <MorseProfiles />
        </div>
      {/if}
    {/snippet}
  </Overlay>
{/key}
