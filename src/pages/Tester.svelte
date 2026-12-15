<script lang='ts'>
  import type { MatrixState, Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import Board from '../components/Board.svelte'
  import Button from '../components/ui/Button.svelte'
  import UnlockOverlay from '../components/UnlockOverlay.svelte'
  import { renderVariants } from '../lib/layout'
  import { pressedCells } from '../lib/matrix'
  import { keyboardStore } from '../stores'

  const POLL_MS = 70

  let unlocking = $state(false)
  let matrix = $state.raw<MatrixState | null>(null)
  let resetVersion = 0
  const seen = new SvelteSet<string>()

  const caps = $derived(keyboardStore.device?.capabilities)
  const status = $derived(keyboardStore.status)
  const locked = $derived(!keyboardStore.isDemo && (status?.lockStatus.locked ?? true))
  /// Permanently locked firmware has no challenge to hold, so no way in.
  const lockable = $derived((status?.lockStatus.key_positions.length ?? 0) > 0)
  const variants = $derived(renderVariants(keyboardStore.device?.layout, caps))
  const variant = $derived<Variant | undefined>(
    variants[keyboardStore.device?.layout.default_variant ?? 0] ?? variants[0],
  )
  const pressed = $derived(matrix && caps ? pressedCells(matrix, caps.num_rows, caps.num_cols) : new Set<string>())

  function reset() {
    resetVersion++
    seen.clear()
  }

  function pollWhileUnlocked() {
    if (keyboardStore.isDemo || locked || !caps) return
    const { num_rows: rows, num_cols: cols } = caps
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>

    async function poll() {
      const started = performance.now()
      const version = resetVersion
      const result = await keyboardStore.refreshMatrixState()
      if (cancelled) return
      if (result.isOk() && result.value && version === resetVersion) {
        matrix = result.value
        for (const cell of pressedCells(matrix, rows, cols)) seen.add(cell)
      }
      // Include transport latency in the interval and keep only one read in flight.
      const delay = result.isErr() ? POLL_MS * 8 : Math.max(0, POLL_MS - (performance.now() - started))
      timer = setTimeout(() => void poll(), delay)
    }

    void poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
      matrix = null
    }
  }
</script>

<div
  {@attach pollWhileUnlocked}
  class='tester-page'>
  <div class='page-title'>
    <div>
      <h1 class='text-xl font-semibold tracking-tight text-foreground'>
        Matrix tester
      </h1>
    </div>
    <div class='page-actions'>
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
    <div class='tester-lock'>
      <Icon class='text-muted-foreground' icon='lucide:lock-open' width={23} height={23} />
      <h2>Keyboard locked</h2>
      {#if lockable}
        <p>Unlock to read the key matrix.</p>
        <Button variant='brand' onclick={() => (unlocking = true)}>
          <Icon icon='lucide:lock-open' width={15} height={15} />
          Unlock keyboard
        </Button>
      {:else}
        <p class='text-xs text-muted-foreground'>
          This firmware has no unlock keys, so the lock is permanent.
        </p>
      {/if}
    </div>
  {:else if variant}
    <Board
      {variant}
      {caps}
      layer={keyboardStore.config?.keymap[status?.currentLayer ?? 0] ?? []}
      selected={null}
      {pressed}
      marked={seen}
      onselect={(row, col) => { if (keyboardStore.isDemo) seen.add(`${row},${col}`) }}
      onassign={() => {}}
    />
    <div class='test-footer'>
      <span class='inline-flex items-center gap-1.5'><i class='test-live'></i>Pressed</span>
      <span class='inline-flex items-center gap-1.5'><i class='
        size-[5px] rounded-full bg-brand
      '></i>Tested</span>
      <span class='ml-auto whitespace-nowrap'>Layer <b class='text-foreground'>{status?.currentLayer ?? 0}</b></span>
      <span class='whitespace-nowrap'>WPM <b class='text-foreground'>{status?.wpm ?? 0}</b></span>
      {#each [['Caps', status?.ledIndicator.caps_lock], ['Num', status?.ledIndicator.num_lock], ['Scroll', status?.ledIndicator.scroll_lock]] as [label, on] (label)}
        <span class='inline-flex items-center gap-1.5'>
          <span
            class={[
              'size-[5px] rounded-full',
              on ? 'bg-ok-bright' : 'bg-[#a0a8af]',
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
