<script lang='ts'>
  import type { Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import Board from '../components/Board.svelte'
  import Button from '../components/ui/Button.svelte'
  import Card from '../components/ui/Card.svelte'
  import UnlockOverlay from '../components/UnlockOverlay.svelte'
  import { renderVariants } from '../lib/layout'
  import { pressedCells } from '../lib/matrix'
  import { keyboardStore } from '../stores'

  const POLL_MS = 120

  let unlocking = $state(false)
  /// Cells seen pressed since the page opened, so a flaky switch leaves a trace.
  const seen = new SvelteSet<string>()

  const caps = $derived(keyboardStore.device?.capabilities)
  const status = $derived(keyboardStore.status)
  const locked = $derived(status?.lockStatus.locked ?? true)
  /// Permanently locked firmware has no challenge to hold, so no way in.
  const lockable = $derived((status?.lockStatus.key_positions.length ?? 0) > 0)
  const variants = $derived(renderVariants(keyboardStore.device?.layout, caps))
  const variant = $derived<Variant | undefined>(
    variants[keyboardStore.device?.layout.default_variant ?? 0] ?? variants[0],
  )
  const pressed = $derived.by(() => {
    const state = status?.matrixState
    if (!state || !caps) return new Set<string>()
    return pressedCells(state, caps.num_rows, caps.num_cols)
  })

  function pollWhileUnlocked() {
    if (locked) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    // Self-scheduling: each poll is a queued client call, and a slow link must
    // not pile up a burst of them.
    const poll = () => {
      void keyboardStore.refreshMatrixState().match(
        () => { if (!cancelled) timer = setTimeout(poll, POLL_MS) },
        () => { if (!cancelled) timer = setTimeout(poll, POLL_MS * 8) },
      )
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }
</script>

<div
  {@attach pollWhileUnlocked}
  {@attach () => { for (const cell of pressed) seen.add(cell) }} class='
    mx-auto flex min-h-0 w-[calc(100%-24px)] max-w-[1056px] flex-1 flex-col
    gap-3 pt-8 pb-5
    sm:w-[calc(100%-48px)]
  '>
  <div class='
    flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2
  '>
    <div>
      <h1 class='text-xl font-semibold tracking-tight text-foreground'>
        Matrix tester
      </h1>
    </div>
    <div class='
      ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs
      text-muted-foreground
    '>
      <span>
        Tested <b class='text-foreground'>{seen.size}</b>
        / {variant?.keys.length ?? 0}
      </span>
      <Button size='sm' disabled={seen.size === 0} onclick={() => seen.clear()}>
        Reset
      </Button>
    </div>
  </div>

  {#if locked}
    <Card class='flex flex-1 flex-col items-center justify-center gap-3'>
      <Icon class='text-muted-foreground' icon='lucide:lock' width={28} height={28} />
      <p class='text-sm font-medium'>Keyboard locked</p>
      {#if lockable}
        <Button variant='brand' onclick={() => (unlocking = true)}>
          <Icon icon='lucide:lock-open' width={15} height={15} />
          Unlock keyboard
        </Button>
      {:else}
        <p class='text-xs text-muted-foreground'>
          This firmware has no unlock keys, so the lock is permanent.
        </p>
      {/if}
    </Card>
  {:else if variant}
    <Board
      {variant}
      {caps}
      layer={keyboardStore.config?.keymap[status?.currentLayer ?? 0] ?? []}
      layerIndex={0}
      selected={null}
      {pressed}
      marked={seen}
      onselect={() => {}}
      onassign={() => {}}
    />
    <div class='
      flex min-h-[38px] flex-none flex-wrap items-center gap-x-4 gap-y-2
      border-t border-border py-2 text-xs text-muted-foreground
    '>
      <span class='inline-flex items-center gap-1.5'><i class='
        size-2.5 rounded-xs border border-brand
      '></i>Pressed</span>
      <span class='inline-flex items-center gap-1.5'><i class='
        size-1.5 rounded-full bg-brand
      '></i>Tested</span>
      <span class='ml-auto whitespace-nowrap'>Layer <b class='text-foreground'>{status?.currentLayer ?? 0}</b></span>
      <span class='whitespace-nowrap'>WPM <b class='text-foreground'>{status?.wpm ?? 0}</b></span>
      {#each [['Caps', status?.ledIndicator.caps_lock], ['Num', status?.ledIndicator.num_lock], ['Scroll', status?.ledIndicator.scroll_lock]] as [label, on] (label)}
        <span class='inline-flex items-center gap-1.5'>
          <span
            class={[
              'size-1.5 rounded-full',
              on ? 'bg-ok-bright' : 'bg-muted-foreground/40',
            ]}
          ></span>
          {label}
        </span>
      {/each}
    </div>
  {/if}
</div>

{#if unlocking}
  <UnlockOverlay onclose={() => (unlocking = false)} />
{/if}
