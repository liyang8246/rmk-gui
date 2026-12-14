<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { onMount } from 'svelte'
  import { capLegend } from '../lib/legend'
  import { toast } from '../lib/toast.svelte'
  import { keyboardStore } from '../stores'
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

  function keyLabel(row: number, col: number): string {
    const action = keyboardStore.config?.keymap[0]?.[row]?.[col]
    if (!action) return `R${row}C${col}`
    const legend = capLegend(action, keyboardStore.device?.capabilities).main
    // The base layer can hold a glyph with no name at this position.
    return legend === '—' || legend === '▽' ? `R${row}C${col}` : legend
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

<Overlay
  title='Unlock keyboard'
  slim
  {onclose}
>
  <div class='flex flex-1 flex-col items-center justify-center gap-4'>
    <p class='self-start text-[13px]'>
      Press and hold {positions.length === 1 ? 'this key' : positions.length === 2 ? 'both keys' : `all ${positions.length} keys`} on the keyboard.
    </p>

    <div class='flex flex-wrap items-center justify-center gap-2'>
      {#each positions as [row, col], i ([row, col].join())}
        {#if i > 0}
          <Icon class='text-muted-foreground' icon='lucide:plus' width={14} height={14} />
        {/if}
        <KeyChip label={keyLabel(row, col)} readonly />
      {/each}
    </div>

    <div class='flex items-center gap-2 text-xs'>
      {#if status?.unlocking}
        <span class='size-2 animate-pulse rounded-full bg-brand'></span>
        <span class='text-foreground'>{held} of {positions.length} keys held…</span>
      {:else}
        <span class='size-2 rounded-full bg-muted-foreground'></span>
        <span class='text-muted-foreground'>Waiting for the keyboard…</span>
      {/if}
    </div>
  </div>
</Overlay>
