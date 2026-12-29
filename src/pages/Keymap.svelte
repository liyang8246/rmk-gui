<script module lang='ts'>
  import { lazy } from '../lib/lazy'

  const encoderDialog = lazy(() => import('../components/EncoderOverlay.svelte').then(m => m.default))
  const variantSelect = lazy(() => import('../components/ui/Select.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import type { History } from '../lib/history.svelte'
  import type { KeyAction, Variant } from '../rynk'
  import { onDestroy, onMount } from 'svelte'
  import Board from '../components/Board.svelte'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import LayerTabs from '../components/LayerTabs.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import { sameKeyAction } from '../lib/action-eq'
  import { drag } from '../lib/drag.svelte'
  import { workspaceBlocked } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import { demoSelection } from '../stores/keyboard/demo'

  interface Props {
    history: History
    layer: number
    variantIndex: number
    variants: Variant[]
    onvariant: (index: number) => void
    onlayer: (layer: number) => void
  }

  const { history, layer, variants, variantIndex, onlayer, onvariant }: Props = $props()

  let selected = $state<{ row: number, col: number } | null>(keyboardStore.isDemo ? demoSelection : null)
  let autoAdvance = $state(false)
  let selection = 0
  let editingEncoder = $state<number | null>(null)
  let needsTarget = $state(false)
  let hintTimer: ReturnType<typeof setTimeout>
  onMount(() => keyboardStore.watchDefaultLayer())
  onDestroy(() => clearTimeout(hintTimer))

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

  function select(row: number, col: number) {
    selected = { row, col }
    selection++
  }

  function write(row: number, col: number, action: KeyAction, advance = false) {
    const layerId = layer
    const layout = variantIndex
    const before = actions[row]?.[col]
    if (before === undefined) return
    const edit = selection
    if (advance && variant) {
      const keys = variant.keys
      const at = keys.findIndex(k => k.row === row && k.col === col)
      const next = keys[(at + 1) % keys.length]
      if (next) selected = { row: next.row, col: next.col }
    }
    history.writes++
    void keyboardStore.setKey(layerId, row, col, action).match(
      () => {
        if (!sameKeyAction(before, action)) history.record({ variant: layout, layer: layerId, row, col, before, after: action })
      },
      (error) => {
        if (advance && selected && selection === edit) select(row, col)
        toast.error(describeKeyboardError(error))
      },
    ).finally(() => history.writes--)
  }

  function assign(action: KeyAction, step = true) {
    if (!selected) {
      clearTimeout(hintTimer)
      needsTarget = true
      hintTimer = setTimeout(() => (needsTarget = false), 1400)
      return
    }
    write(selected.row, selected.col, action, autoAdvance && step)
  }

  function dropOn(row: number, col: number) {
    if (!drag.action) return
    write(row, col, drag.action)
    select(row, col)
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
    if (history.writes) return
    const edit = direction === 'undo' ? history.undo() : history.redo()
    if (!edit) return
    const hidden = !variant?.keys.some(k => k.row === edit.row && k.col === edit.col)
    if (hidden) onvariant(edit.variant)
    if (edit.layer !== layer || hidden) {
      switchLayer(edit.layer)
      select(edit.row, edit.col)
    }
    history.writes++
    void keyboardStore.setKey(edit.layer, edit.row, edit.col, direction === 'undo' ? edit.before : edit.after).match(
      () => {},
      (error) => {
        if (direction === 'undo') history.redo()
        else history.undo()
        toast.error(describeKeyboardError(error))
      },
    ).finally(() => history.writes--)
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
          {#await variantSelect() then VariantSelect}
            <VariantSelect
              items={variants.map((v, i) => ({ value: String(i), label: v.name || `Variant ${i}` }))}
              value={String(variantIndex)}
              label='Layout variant'
              onchange={switchVariant}
            />
          {/await}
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
        <IconBtn icon='rmk:undo-2' title='Undo' disabled={!!history.writes || !history.canUndo} onclick={() => step('undo')} />
        <IconBtn icon='rmk:redo-2' title='Redo' disabled={!!history.writes || !history.canRedo} onclick={() => step('redo')} />
      </div>
    </div>
    {#if variant}
      <Board
        {variant}
        {caps}
        layer={actions}
        {selected}
        onselect={select}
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
  {#await encoderDialog() then EncoderDialog}
    <EncoderDialog
      encoder={editingEncoder}
      {layer}
      onclose={() => (editingEncoder = null)}
    />
  {/await}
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
