<script lang='ts'>
  import type { Cell } from '../lib/picker-layout'
  import type { HidKeyCode } from '../rynk'
  import { hidLegend } from '../lib/keycode'
  import {
    FUNCTION_FLAT,
    MAIN_ROWS,
    NAV_CLUSTER,
    NAV_FLAT,
    NUMPAD,
    NUMPAD_FLAT,
    NUMPAD_UNITS,
    rowWidth,
    span,
    PICKER_UNIT as U,
  } from '../lib/picker-layout'
  import MiniKey from './MiniKey.svelte'

  interface Props {
    current?: HidKeyCode | null
    onpick: (code: HidKeyCode) => void
  }

  const { onpick, current }: Props = $props()

  const GAP = 17
  const mainWidth = span(Math.max(...MAIN_ROWS.map(rowWidth)))
  const navWidth = 3 * 44 - 3
  const padWidth = span(NUMPAD_UNITS.w)

  let available = $state(880)

  /// Widest layout that fits: full 104-key, then TKL, then 60% (which drops the
  /// F-row).
  const mode = $derived.by(() => {
    if (available >= mainWidth + navWidth + padWidth + GAP * 2) return '104'
    if (available >= mainWidth + navWidth + GAP) return '80'
    return '60'
  })

  const rows = $derived(mode === '60' ? MAIN_ROWS.slice(1) : MAIN_ROWS)
  // Whatever the current width drops is re-offered flat, the F-row included —
  // no keycode may become unreachable just because the window is narrow.
  const below = $derived.by(() => {
    if (mode === '104') return []
    if (mode === '80') return NUMPAD_FLAT
    return [...FUNCTION_FLAT, ...NAV_FLAT, ...NUMPAD_FLAT]
  })
  const totalWidth = $derived.by(() => {
    const nav = mode !== '60' ? navWidth + GAP : 0
    const pad = mode === '104' ? padWidth + GAP : 0
    return mainWidth + nav + pad
  })
  const scale = $derived(Math.min(1, available / totalWidth))
</script>

{#snippet keyMini(code: HidKeyCode, w = 1, h = 1, wide = false)}
  {@const legend = hidLegend(code)}
  {@const side = legend.qualifier === 'left' || legend.qualifier === 'right' ? legend.qualifier[0]?.toUpperCase() : undefined}
  <MiniKey
    label={code === 'KpMinus' ? '−' : code === 'NumLock' ? 'Num' : code === 'Application' ? 'App' : legend.label === 'Gui' ? 'GUI' : legend.label}
    sub={side}
    width={wide ? 41 : span(w)}
    height={span(h)}
    current={current === code}
    title={code}
    action={{ Single: { Key: { Hid: code } } }}
    onpick={() => onpick(code)}
  />
{/snippet}

{#snippet block(cells: Cell[][], wide = false)}
  <div class='flex flex-col gap-[3px]'>
    {#each cells as row, ri (ri)}
      <div class='flex h-[33px] gap-[3px]'>
        {#each row as cell, ci (ci)}
          {#if 'gap' in cell}
            <div style:width='{wide ? cell.gap * 44 - 3 : span(cell.gap)}px'></div>
          {:else}
            {@render keyMini(cell.code, cell.w, 1, wide)}
          {/if}
        {/each}
      </div>
    {/each}
  </div>
{/snippet}

<div class='basic-keyboard' bind:clientWidth={available}>
  <!-- The board is one rigid unit that scales to fit; the strip below it is a
       plain wrapping list, so it flows to the panel's width rather than the
       board's — which would wrap it a row early. -->
  <div class='flex justify-center'>
    <div
      class='flex-none'
      style:zoom={scale}
      style:width='{totalWidth}px'
    >
      <div class='flex items-start' style:gap='{GAP}px'>
        {@render block(rows)}
        {#if mode !== '60'}
          <div class='self-end'>{@render block(NAV_CLUSTER, true)}</div>
        {/if}
        {#if mode === '104'}
          <!-- Placed, not rowed: `+` and `Enter` span two rows. -->
          <div
            class='relative self-end'
            style:width='{padWidth}px'
            style:height='{span(NUMPAD_UNITS.h)}px'
          >
            <span class='numpad-title'>Numpad</span>
            {#each NUMPAD as key (key.code)}
              <div class='absolute' style:left='{key.x * U}px' style:top='{key.y * U}px'>
                {@render keyMini(key.code, key.w, key.h)}
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>

  {#if below.length}
    <div class='flex flex-wrap gap-1.5'>
      {#each below as code (code)}
        {@render keyMini(code)}
      {/each}
    </div>
  {/if}
</div>
