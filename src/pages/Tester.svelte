<script module lang='ts'>
  import { lazy } from '../lib/lazy'

  const unlockDialog = lazy(() => import('../components/UnlockOverlay.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import type { MatrixState, Variant } from '../rynk'
  import { SvelteMap, SvelteSet } from 'svelte/reactivity'
  import Board from '../components/Board.svelte'
  import Button from '../components/ui/Button.svelte'
  import Icon from '../components/ui/Icon.svelte'
  import { asHidKey } from '../lib/keycatalog'
  import { demoKeyboardCode, pressedCells, sameMatrix } from '../lib/matrix'
  import { workspaceBlocked } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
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
  const locked = $derived(!keyboardStore.isDemo && (status?.lockStatus.locked ?? true))
  /// Permanently locked firmware has no challenge to hold, so no way in.
  const lockable = $derived((status?.lockStatus.key_positions.length ?? 0) > 0)
  const { variant }: { variant?: Variant } = $props()
  const visible = $derived(new Set(variant?.keys.map(k => `${k.row},${k.col}`)))
  const layer = $derived(keyboardStore.config?.keymap[status?.currentLayer ?? 0] ?? [])
  const held = new SvelteMap<string | number, string>()
  const pressed = $derived(matrix && caps ? pressedCells(matrix, caps.num_rows, caps.num_cols) : new Set(held.values()))
  let keyboardNavigation = false
  let testTitle: HTMLHeadingElement

  function press(source: string | number, cell: string) {
    held.set(source, cell)
    seen.add(cell)
  }

  function testKey(event: KeyboardEvent) {
    if (locked || event.isComposing || event.defaultPrevented || workspaceBlocked()) return
    if (event.code === 'Tab') {
      // The first Tab lands on the test surface. A second Tab reaches the controls.
      if (!keyboardNavigation && !event.shiftKey) {
        event.preventDefault()
        testTitle.focus()
      }
      keyboardNavigation = true
    }
    if ((event.ctrlKey || event.metaKey) && !/^(?:Control|Meta)/.test(event.code)) return
    const activates = (event.key === 'Enter' || event.code === 'Space') && event.target instanceof HTMLButtonElement
    if (activates && keyboardNavigation) return
    if (activates) event.preventDefault()
    if (!keyboardStore.isDemo) return
    for (const { row, col } of variant?.keys ?? []) {
      const action = layer[row]?.[col]
      const hid = action && asHidKey(action)
      if (hid && demoKeyboardCode(hid) === event.code) {
        if (!event.repeat) press(event.code, `${row},${col}`)
        break
      }
    }
  }

  function reset() {
    held.clear()
    seen.clear()
    restart()
  }

  function pollWhileUnlocked() {
    if (keyboardStore.isDemo || locked || !caps) return
    const { num_rows: rows, num_cols: cols } = caps
    const read = keyboardStore.openMatrixTester()
    let lastTested: MatrixState | null = null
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
      const changed = !sameMatrix(matrix, state.pressed)
      if (changed) matrix = state.pressed
      captureHint = state.tested ? null : 'snapshot'
      // Firmware can report a brief tap without changing the live bitmap.
      if (mode === 'Start' || (state.tested ? !sameMatrix(lastTested, state.tested) : changed)) {
        const tested = state.tested ? pressedCells(state.tested, rows, cols) : pressed
        for (const cell of tested) {
          if (visible.has(cell)) seen.add(cell)
        }
        lastTested = state.tested
      }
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

<svelte:window
  onkeydown={testKey}
  onkeyup={e => held.delete(e.code)}
  onpointerdown={() => (keyboardNavigation = false)}
  onpointerup={e => held.delete(e.pointerId)}
  onpointercancel={e => held.delete(e.pointerId)}
  onblur={() => held.clear()}
/>

<div
  {@attach pollWhileUnlocked}
  class='tester-page'>
  <div class='page-title' data-tauri-drag-region={macTitlebar}>
    <div>
      <h1 class='text-xl font-semibold tracking-tight text-foreground' tabindex='-1' {@attach (node) => { testTitle = node }}>
        Key test
      </h1>
    </div>
    <div class='page-actions'>
      <span>
        Tested <b class='text-foreground'>{seen.size}</b>
        / {visible.size}
      </span>
      <Button size='sm' disabled={seen.size === 0} onclick={reset}>
        Reset
      </Button>
    </div>
  </div>

  {#if locked}
    <div class='tester-lock'>
      <Icon class='text-muted-foreground' icon='lucide:lock' width={23} height={23} />
      <h2>Keyboard locked</h2>
      {#if lockable}
        <Button variant='brand' onclick={() => (unlocking = true)}>
          <Icon icon='lucide:lock-open' width={15} height={15} />
          Unlock keyboard
        </Button>
      {:else}
        <p class='text-xs text-muted-foreground'>
          This keyboard can’t be unlocked.
        </p>
      {/if}
    </div>
  {:else if variant}
    <Board
      {variant}
      {caps}
      {layer}
      selected={null}
      {pressed}
      marked={seen}
      onpress={keyboardStore.isDemo ? press : undefined}
      onselect={(row, col) => { if (keyboardStore.isDemo) seen.add(`${row},${col}`) }}
      onassign={() => {}}
    />
    <div class='test-footer'>
      <span class='inline-flex items-center gap-1.5'><i class='test-live'></i>Pressed</span>
      <span class='inline-flex items-center gap-1.5'><i class='
        size-[5px] rounded-full bg-brand
      '></i>Tested</span>
      {#if captureHint}
        <span class='text-muted-foreground' role='status'>
          {captureHint === 'busy' ? 'Key test busy on another connection' : 'Hold each key to mark'}
        </span>
      {/if}
      {#if !keyboardStore.isDemo}
        <span class='ml-auto whitespace-nowrap'>Layer <b class='
          text-foreground
        '>{status?.currentLayer ?? 0}</b></span>
        <span class='whitespace-nowrap'>WPM <b class='text-foreground'>{status?.wpm ?? 0}</b></span>
        {#each [['Caps', status?.ledIndicator.caps_lock], ['Num', status?.ledIndicator.num_lock], ['Scroll', status?.ledIndicator.scroll_lock]] as [label, on] (label)}
          <span class='inline-flex items-center gap-1.5'>
            <span
              class={[
                'size-[5px] rounded-full',
                on ? 'bg-ok-bright' : 'bg-muted-foreground/50',
              ]}
            ></span>
            {label}
          </span>
        {/each}
      {/if}
    </div>
  {/if}
</div>

{#if unlocking}
  {#if unlockDialog.current}
    {@const UnlockDialog = unlockDialog.current}
    <UnlockDialog onclose={() => (unlocking = false)} />
  {:else}
    {#await unlockDialog.load() then UnlockDialog}
      <UnlockDialog onclose={() => (unlocking = false)} />
    {/await}
  {/if}
{/if}
