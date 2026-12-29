<script module lang='ts'>
  import { lazy } from '../lib/lazy'

  const encoderDialog = lazy(() => import('../components/EncoderOverlay.svelte').then(m => m.default))
  const variantSelect = lazy(() => import('../components/ui/Select.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import type { KeyAction, Variant } from '../rynk'
  import { onDestroy, onMount } from 'svelte'
  import Board from '../components/Board.svelte'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import LayerTabs from '../components/LayerTabs.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import { sameKeyAction } from '../lib/action-eq'
  import { drag } from '../lib/drag.svelte'
  import { History } from '../lib/history.svelte'
  import { workspaceBlocked } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { demoSelection } from '../stores/keyboard/demo'

  interface Props {
    layer: number
    variantIndex: number
    variants: Variant[]
    onvariant: (index: number) => void
    onlayer: (layer: number) => void
  }

  const { layer, variants, variantIndex, onlayer, onvariant }: Props = $props()

  let selected = $state<{ row: number, col: number } | null>(keyboardStore.isDemo ? demoSelection : null)
  let autoAdvance = $state(false)
  let editingEncoder = $state<number | null>(null)
  let needsTarget = $state(false)
  let hintTimer: ReturnType<typeof setTimeout>
  onMount(() => keyboardStore.watchDefaultLayer())
  onDestroy(() => clearTimeout(hintTimer))

  const history = new History()
  let writes = $state(0)

  const caps = $derived(keyboardStore.device?.capabilities)
  const variant = $derived(variants[variantIndex] ?? variants[0])
  const actions = $derived(keyboardStore.config?.keymap[layer] ?? [])
  const binding = $derived(selected ? actions[selected.row]?.[selected.col] : undefined)
  const hasEncoders = $derived((keyboardStore.config?.encoders.length ?? 0) > 0)

  function switchLayer(next: number) {
    onlayer(next)
    selected = null
    needsTarget = false
  }

  function switchVariant(value: string) {
    selected = null
    needsTarget = false
    onvariant(Number(value))
  }

  function write(row: number, col: number, action: KeyAction) {
    const layerId = layer
    const before = actions[row]?.[col]
    if (before === undefined) return
    writes++
    void keyboardStore.setKey(layerId, row, col, action).match(
      () => {
        if (!sameKeyAction(before, action)) history.record({ layer: layerId, row, col, before, after: action })
      },
      e => toast.error(describeKeyboardError(e)),
    ).finally(() => writes--)
  }

  /// Walks the variant's own key order, so auto-advance follows the board's
  /// reading order rather than the raw matrix.
  function advance() {
    if (!variant || !selected) return
    const keys = variant.keys
    const at = keys.findIndex(k => k.row === selected!.row && k.col === selected!.col)
    const next = keys[(at + 1) % keys.length]
    if (next) selected = { row: next.row, col: next.col }
  }

  function assign(action: KeyAction, step = true) {
    if (!selected) {
      clearTimeout(hintTimer)
      needsTarget = true
      hintTimer = setTimeout(() => (needsTarget = false), 1400)
      return
    }
    write(selected.row, selected.col, action)
    if (autoAdvance && step) advance()
  }

  function dropOn(row: number, col: number) {
    if (!drag.action) return
    write(row, col, drag.action)
    selected = { row, col }
    drag.end()
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
    if (e.target instanceof HTMLElement && (e.target.matches('input, textarea') || e.target.isContentEditable)) return
    if (workspaceBlocked()) return
    e.preventDefault()
    step(e.shiftKey ? 'redo' : 'undo')
  }

  function step(direction: 'undo' | 'redo') {
    if (writes) return
    const edit = direction === 'undo' ? history.undo() : history.redo()
    if (!edit) return
    if (edit.layer !== layer) {
      switchLayer(edit.layer)
      if (variant?.keys.some(k => k.row === edit.row && k.col === edit.col))
        selected = { row: edit.row, col: edit.col }
    }
    writes++
    void keyboardStore.setKey(edit.layer, edit.row, edit.col, direction === 'undo' ? edit.before : edit.after).match(
      () => {},
      (error) => {
        if (direction === 'undo') history.redo()
        else history.undo()
        toast.error(describeKeyboardError(error))
      },
    ).finally(() => writes--)
  }
</script>

<svelte:window {onkeydown} />

<div class='desktop-keymap' data-tauri-drag-region={macTitlebar}>
  <section class='desktop-board-pane desktop-pane' aria-label='Keyboard' data-needs-target={(needsTarget && !selected) || undefined}>
    <span class='sr-only' role='status'>{needsTarget && !selected ? 'Select a key on the keyboard first.' : ''}</span>
    <div class='board-toolbar' data-tauri-drag-region={macTitlebar}>
      <div class='layer-tools'>
        <LayerTabs
          count={caps?.num_layers ?? 1}
          {layer}
          defaultLayer={keyboardStore.config?.defaultLayer}
          onselect={switchLayer}
        />
        {#if variants.length > 1}
          {#if variantSelect.current}
            {@const VariantSelect = variantSelect.current}
            <VariantSelect
              items={variants.map((v, i) => ({ value: String(i), label: v.name || `Variant ${i}` }))}
              value={String(variantIndex)}
              label='Layout variant'
              onchange={switchVariant}
            />
          {:else}
            {#await variantSelect.load() then VariantSelect}
              <VariantSelect
                items={variants.map((v, i) => ({ value: String(i), label: v.name || `Variant ${i}` }))}
                value={String(variantIndex)}
                label='Layout variant'
                onchange={switchVariant}
              />
            {/await}
          {/if}
        {/if}
      </div>
      <div class='history-tools'>
        <button
          type='button'
          class='desktop-hover auto-advance'
          role='switch'
          aria-checked={autoAdvance}
          onclick={() => (autoAdvance = !autoAdvance)}
        >
          Auto-advance <span class='desktop-switch' aria-hidden='true'></span>
        </button>
        <span class='history-divider' aria-hidden='true'></span>
        <IconBtn icon='rmk:undo-2' title='Undo' disabled={!!writes || !history.canUndo} onclick={() => step('undo')} />
        <IconBtn icon='rmk:redo-2' title='Redo' disabled={!!writes || !history.canRedo} onclick={() => step('redo')} />
      </div>
    </div>
    {#if variant}
      <Board
        {variant}
        {caps}
        layer={actions}
        {selected}
        onselect={(row, col) => { selected = { row, col } }}
        onassign={dropOn}
        onencoder={hasEncoders ? id => (editingEncoder = id) : undefined}
      />
    {/if}
  </section>

  <section class='desktop-picker-pane desktop-pane' aria-label='Key picker'>
    <KeycodeSelect {binding} target={selected ? `${layer}:${selected.row}:${selected.col}` : ''} panel onpick={assign} />
  </section>
</div>

{#if editingEncoder !== null}
  {#if encoderDialog.current}
    {@const EncoderDialog = encoderDialog.current}
    <EncoderDialog
      encoder={editingEncoder}
      {layer}
      onclose={() => (editingEncoder = null)}
    />
  {:else}
    {#await encoderDialog.load() then EncoderDialog}
      <EncoderDialog
        encoder={editingEncoder}
        {layer}
        onclose={() => (editingEncoder = null)}
      />
    {/await}
  {/if}
{/if}

<style>
  .desktop-board-pane[data-needs-target] :global(.physical-key) {
    outline: 1px solid color-mix(in srgb, var(--rmk-brand-darker) 54%, transparent);
    outline-offset: -1px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .desktop-board-pane[data-needs-target] :global(.physical-key) { animation: suggest 1.4s ease-out; }
    @keyframes suggest {
      from, to { outline-color: transparent; }
      10%, 50% { outline-color: color-mix(in srgb, var(--rmk-brand-darker) 54%, transparent); }
    }
  }
</style>
