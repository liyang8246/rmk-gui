<script lang='ts'>
  import { onMount } from 'svelte'
  import { ruleLegend } from '../lib/legend'
  import { toast } from '../lib/toast.svelte'
  import { keyboardStore } from '../stores'
  import Button from './ui/Button.svelte'
  import KeyChip from './ui/KeyChip.svelte'
  import Overlay from './ui/Overlay.svelte'

  interface Props {
    onclose: () => void
  }

  const { onclose }: Props = $props()

  /// The firmware samples the held challenge on each poll and lapses ~500ms
  /// after polls stop, so cancelling is simply closing this overlay.
  const POLL_MS = 150

  const status = $derived(keyboardStore.status?.lockStatus)
  const positions = $derived(status?.key_positions ?? [])
  const held = $derived(positions.length - (status?.remaining_keys ?? positions.length))

  function keyLabel(row: number, col: number) {
    const config = keyboardStore.config
    const active = config?.keymap[keyboardStore.status?.currentLayer ?? config.defaultLayer]?.[row]?.[col]
    const action = active === 'Transparent' ? config?.keymap[config.defaultLayer]?.[row]?.[col] : active
    if (!action || action === 'No' || action === 'Transparent') return { label: `R${row}C${col}` }
    return ruleLegend(action, keyboardStore.device?.capabilities)
  }

  onMount(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    // Self-scheduling rather than an interval: a poll is a queued client call,
    // and a slow link must not pile up a burst of them.
    const poll = () => {
      void keyboardStore.unlockPoll().match(
        (s) => {
          if (cancelled) return
          if (!s.locked) {
            toast.success('Keyboard unlocked')
            onclose()
            return
          }
          timer = setTimeout(poll, POLL_MS)
        },
        () => { if (!cancelled) timer = setTimeout(poll, POLL_MS * 4) },
      )
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  })
</script>

<!-- The keyboard can send Escape while firmware samples the unlock chord. -->
<svelte:window onkeydowncapture={(event) => {
  if (event.key === 'Escape') event.preventDefault()
}} />

<Overlay
  title='Unlock keyboard'
  slim
  {onclose}
>
  {#snippet children(close)}
    <div class='flex flex-1 flex-col gap-4'>
      <div class='unlock-content' tabindex='-1' data-initial-focus>
        <p>
          Press and hold {positions.length === 1 ? 'this key' : positions.length === 2 ? 'both keys' : `all ${positions.length} keys`} on the keyboard.
        </p>

        <div class='unlock-challenge'>
          {#each positions as [row, col], i ([row, col].join())}
            {#if i > 0}
              <span class='text-muted-foreground' aria-hidden='true'>+</span>
            {/if}
            <KeyChip {...keyLabel(row, col)} readonly />
          {/each}
        </div>

        <div class='unlock-progress' role='status'>
          {#if status?.unlocking}
            <span class='size-2 animate-pulse rounded-full bg-brand'></span>
            <span class='text-foreground'>{held} of {positions.length} keys held…</span>
          {:else}
            <span class='text-muted-foreground'>Waiting for the keyboard…</span>
          {/if}
        </div>
      </div>
      <div class='confirm-actions'>
        <Button onclick={close}>Cancel</Button>
      </div>
    </div>
  {/snippet}
</Overlay>
