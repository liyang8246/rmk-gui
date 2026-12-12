<script lang='ts'>
  import type { KeyAction, Variant } from '../rynk'
  import Board from '../components/Board.svelte'
  import EncoderOverlay from '../components/EncoderOverlay.svelte'
  import KeycodeSelect from '../components/KeycodeSelect.svelte'
  import LayerTabs from '../components/LayerTabs.svelte'
  import IconBtn from '../components/ui/IconBtn.svelte'
  import Select from '../components/ui/Select.svelte'
  import { drag } from '../lib/drag.svelte'
  import { History } from '../lib/history.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  interface Props {
    layer: number
    variantIndex: number
    variants: Variant[]
    onvariant: (index: number) => void
    onlayer: (layer: number) => void
  }

  const { layer, variants, variantIndex, onlayer, onvariant }: Props = $props()

  let selected = $state<{ row: number, col: number } | null>(null)
  let autoAdvance = $state(false)
  let editingEncoder = $state<number | null>(null)

  const history = new History()

  const caps = $derived(keyboardStore.device?.capabilities)
  const variant = $derived(variants[variantIndex] ?? variants[0])
  const actions = $derived(keyboardStore.config?.keymap[layer] ?? [])
  const binding = $derived(selected ? actions[selected.row]?.[selected.col] : undefined)
  const hasEncoders = $derived((keyboardStore.config?.encoders.length ?? 0) > 0)

  function switchLayer(next: number) {
    onlayer(next)
    selected = null
  }

  function write(row: number, col: number, action: KeyAction) {
    const layerId = layer
    const before = actions[row]?.[col]
    if (before === undefined) return
    void keyboardStore.setKey(layerId, row, col, action).match(
      () => history.record({ layer: layerId, row, col, before, after: action }),
      e => toast.error(describeKeyboardError(e)),
    )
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
    if (!selected) return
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
    const target = e.target as HTMLElement | null
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
    e.preventDefault()
    const edit = e.shiftKey ? history.redo() : history.undo()
    if (!edit) return
    // Undo is another write, not a rollback: the keyboard already has the edit.
    void keyboardStore
      .setKey(edit.layer, edit.row, edit.col, e.shiftKey ? edit.after : edit.before)
      .mapErr(err => toast.error(describeKeyboardError(err)))
  }

  function step(direction: 'undo' | 'redo') {
    const edit = direction === 'undo' ? history.undo() : history.redo()
    if (!edit) return
    void keyboardStore
      .setKey(edit.layer, edit.row, edit.col, direction === 'undo' ? edit.before : edit.after)
      .mapErr(err => toast.error(describeKeyboardError(err)))
  }
</script>

<svelte:window {onkeydown} />

<div class='desktop-keymap'>
  <section class='desktop-board-pane desktop-pane' aria-label='Keyboard'>
    <div class='
      flex min-w-0 flex-none flex-wrap items-center justify-between gap-x-3
      gap-y-1 px-3 pt-2
    '>
      <div class='flex max-w-full min-w-0 flex-wrap items-center gap-2'>
        <LayerTabs
          count={caps?.num_layers ?? 1}
          {layer}
          defaultLayer={keyboardStore.config?.defaultLayer}
          onselect={switchLayer}
        />
        {#if variants.length > 1}
          <Select
            items={variants.map((v, i) => ({ value: String(i), label: v.name || `Variant ${i}` }))}
            value={String(variantIndex)}
            label='Layout variant'
            onchange={v => onvariant(Number(v))}
          />
        {/if}
      </div>
      <div class='
        ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5
      '>
        <button
          type='button'
          class='desktop-hover desktop-action'
          role='switch'
          aria-checked={autoAdvance}
          onclick={() => (autoAdvance = !autoAdvance)}
        >
          Auto-advance <span class='desktop-switch' aria-hidden='true'></span>
        </button>
        <div class='flex flex-none items-center gap-0.5'>
          <span class='mx-1 h-3.5 w-px bg-border' aria-hidden='true'></span>
          <IconBtn icon='lucide:undo-2' title='Undo' disabled={!history.canUndo} onclick={() => step('undo')} />
          <IconBtn icon='lucide:redo-2' title='Redo' disabled={!history.canRedo} onclick={() => step('redo')} />
        </div>
      </div>
    </div>
    {#if variant}
      <Board
        {variant}
        {caps}
        layer={actions}
        layerIndex={layer}
        {selected}
        onselect={(row, col) => { selected = { row, col } }}
        onassign={dropOn}
        onencoder={hasEncoders ? id => (editingEncoder = id) : undefined}
      />
    {/if}
  </section>

  <section class='desktop-picker-pane desktop-pane' aria-label='Key Picker'>
    <KeycodeSelect {caps} {binding} target={selected ? `${layer}:${selected.row}:${selected.col}` : ''} panel onpick={assign} />
  </section>
</div>

{#if editingEncoder !== null}
  <EncoderOverlay
    encoder={editingEncoder}
    {layer}
    onclose={() => (editingEncoder = null)}
  />
{/if}
