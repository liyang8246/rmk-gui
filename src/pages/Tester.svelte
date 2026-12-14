<script lang='ts'>
  import type { MatrixState, Variant } from '../rynk'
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
  let matrix = $state.raw<MatrixState | null>(null)
  let captureHint = $state<'snapshot' | 'busy' | null>(null)
  let restart = () => {}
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
  const pressed = $derived(matrix && caps ? pressedCells(matrix, caps.num_rows, caps.num_cols) : new Set<string>())

  function reset() {
    seen.clear()
    restart()
  }

  function pollWhileUnlocked() {
    if (locked || !caps) return
    const { num_rows: rows, num_cols: cols } = caps
    const read = keyboardStore.openMatrixTester()
    let request = 0
    let timer: ReturnType<typeof setTimeout>

    async function poll(mode: 'Start' | 'Sample') {
      const current = ++request
      const result = await read(mode)
      if (current !== request) return
      if (result.isErr()) {
        const error = result.error
        if (error.type === 'rynk' && error.code === 'Busy') captureHint = 'busy'
        timer = setTimeout(() => void poll('Start'), POLL_MS * 8)
        return
      }

      const state = result.value
      if (!state) return
      matrix = state.pressed
      captureHint = state.tested ? null : 'snapshot'
      for (const cell of pressedCells(state.tested ?? state.pressed, rows, cols)) seen.add(cell)
      timer = setTimeout(() => void poll('Sample'), POLL_MS)
    }

    restart = () => {
      clearTimeout(timer)
      void poll('Start')
    }
    void poll('Start')
    return () => {
      request++
      clearTimeout(timer)
      restart = () => {}
      matrix = null
      captureHint = null
      void read('Stop')
    }
  }
</script>

<div
  {@attach pollWhileUnlocked}
  class='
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
      <Button size='sm' disabled={seen.size === 0} onclick={reset}>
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
    {#if captureHint}
      <p class='text-xs text-muted-foreground' role='status'>
        {captureHint === 'busy' ? 'The matrix is being tested on another connection.' : 'Hold each key until it is marked.'}
      </p>
    {/if}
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
