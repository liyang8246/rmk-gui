<script lang='ts'>
  import type { ProfileView } from '../lib/screens.svelte'
  import type { KeyAction } from '../rynk'
  import Icon from '@iconify/svelte'
  import { keyActionText } from '../lib/keycode'
  import { screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import KeycodeSelect from './KeycodeSelect.svelte'
  import MorseProfiles from './MorseProfiles.svelte'
  import Overlay from './ui/Overlay.svelte'

  interface Props {
    encoder: number
    layer: number
    onclose: () => void
  }

  const { encoder, layer, onclose }: Props = $props()

  type Direction = 'clockwise' | 'counter_clockwise'

  let direction = $state<Direction>('clockwise')
  let managingProfiles = $state(false)

  const action = $derived(keyboardStore.config?.encoders[encoder]?.[layer])

  function openProfiles(view: ProfileView) {
    screens.profileView = view
    managingProfiles = true
  }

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
  title={managingProfiles ? 'Morse profiles' : `Encoder ${encoder}`}
  subtitle={managingProfiles ? undefined : `Layer ${layer}`}
  onback={managingProfiles ? () => (managingProfiles = false) : undefined}
  {onclose}
>
  <div class={['dialog-content flex-col', managingProfiles && 'hidden']}>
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

    <KeycodeSelect onpick={assign} onmanageprofile={openProfiles} binding={action?.[direction]} target={direction} />
  </div>
  {#if managingProfiles}
    <div class='dialog-profiles'>
      <MorseProfiles />
    </div>
  {/if}
</Overlay>
