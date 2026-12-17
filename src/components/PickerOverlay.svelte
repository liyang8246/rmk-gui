<script lang='ts'>
  import type { DeviceCapabilities, KeyAction } from '../rynk'
  import { pickerBindingLabel } from '../lib/legend'
  import KeycodeSelect from './KeycodeSelect.svelte'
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
</script>

<!-- A second pick can start while the previous dialog is still fading out. -->
{#key target}
  <Overlay {title} {subtitle} {onremove} {onclose} current={binding ? pickerBindingLabel(binding, caps) : undefined}>
    {#snippet children(close)}
      <KeycodeSelect {caps} {binding} {actionOnly} {macroOnly} onpick={(action) => {
        if (onpick(action) !== false) close()
      }} />
    {/snippet}
  </Overlay>
{/key}
