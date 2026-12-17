<script lang='ts'>
  import type { KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { keyActionText } from '../lib/keycode'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import KeycodeSelect from './KeycodeSelect.svelte'
  import Overlay from './ui/Overlay.svelte'

  interface Props {
    encoder: number
    layer: number
    onclose: () => void
  }

  const { encoder, layer, onclose }: Props = $props()

  type Direction = 'clockwise' | 'counter_clockwise'

  let direction = $state<Direction>('clockwise')

  const caps = $derived(keyboardStore.device?.capabilities)
  const action = $derived(keyboardStore.config?.encoders[encoder]?.[layer])

  function assign(picked: KeyAction) {
    const current = action
    if (!current) return
    const filled = direction
    void keyboardStore
      .setEncoder(encoder, layer, { ...current, [filled]: picked })
      .match(
        // Flip to the other direction so CW then CCW is two picks, not four clicks.
        () => { if (filled === 'clockwise') direction = 'counter_clockwise' },
        e => toast.error(describeKeyboardError(e)),
      )
  }

  const DIRECTIONS = [
    { value: 'clockwise', label: 'Clockwise', icon: 'lucide:rotate-cw' },
    { value: 'counter_clockwise', label: 'Counter-clockwise', icon: 'lucide:rotate-ccw' },
  ] as const satisfies readonly { value: Direction, label: string, icon: string }[]
</script>

<Overlay
  title='Encoder {encoder}'
  subtitle='Layer {layer}'
  {onclose}
>
  <div class='dialog-content flex-col'>
    <div class='encoder-slots tap-hold-slots' role='group' aria-label='Encoder direction'>
      {#each DIRECTIONS as dir (dir.value)}
        {@const on = direction === dir.value}
        <button
          class='slot-choice'
          type='button'
          aria-pressed={on}
          data-active={on || undefined}
          onclick={() => (direction = dir.value)}
        >
          <Icon icon={dir.icon} width={15} height={15} />
          {dir.label}
          <span>{action ? keyActionText(action[dir.value]) : '—'}</span>
        </button>
      {/each}
    </div>

    <KeycodeSelect {caps} onpick={assign} binding={action?.[direction]} target={direction} />
  </div>
</Overlay>
