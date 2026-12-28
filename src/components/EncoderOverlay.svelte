<script lang='ts'>
  import type { KeyAction } from '../rynk'
  import { keyActionText } from '../lib/keycode'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import PickerOverlay from './PickerOverlay.svelte'
  import Icon from './ui/Icon.svelte'

  interface Props {
    encoder: number
    layer: number
    onclose: () => void
  }

  const { encoder, layer, onclose }: Props = $props()

  type Direction = 'clockwise' | 'counter_clockwise'

  let direction = $state<Direction>('clockwise')

  const action = $derived(keyboardStore.config?.encoders[encoder]?.[layer])

  function assign(picked: KeyAction): false {
    const current = action
    if (!current) return false
    const filled = direction
    void keyboardStore
      .setEncoder(encoder, layer, { ...current, [filled]: picked })
      .match(
        // Flip to the other direction so CW then CCW is two picks, not four clicks.
        () => { if (filled === 'clockwise') direction = 'counter_clockwise' },
        e => toast.error(describeKeyboardError(e)),
      )
    return false
  }

  const DIRECTIONS = [
    { value: 'clockwise', label: 'Clockwise', icon: 'lucide:rotate-cw' },
    { value: 'counter_clockwise', label: 'Counter-clockwise', icon: 'lucide:rotate-ccw' },
  ] as const satisfies readonly { value: Direction, label: string, icon: string }[]
</script>

<PickerOverlay
  target={encoder}
  title='Encoder {encoder}'
  subtitle='Layer {layer}'
  binding={action?.[direction]}
  pickerTarget={direction}
  showCurrent={false}
  onpick={assign}
  {onclose}
>
  {#snippet header()}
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
  {/snippet}
</PickerOverlay>
