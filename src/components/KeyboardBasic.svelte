<script lang='ts'>
  import type { Cell } from '../lib/picker-layout'
  import type { HidKeyCode } from '../rynk'
  import { MediaQuery } from 'svelte/reactivity'
  import { hidLegend, hidName } from '../lib/keycode'
  import {
    MAIN_ROWS,
    NAV_CLUSTER,
    NUMPAD,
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

  const fullWidth = mainWidth + navWidth + padWidth + GAP * 2
  let available = $state<number>()
  let resizing = $state(false)
  // Keep the navigation keys in place while the sidebar changes the available width.
  const stacked = new MediaQuery('(max-width: 950px)')
  const totalWidth = $derived(stacked.current ? mainWidth : fullWidth)
  const scale = $derived(Math.min(1, (available ?? fullWidth) / totalWidth))
  const scaling = $derived(resizing && !stacked.current && scale < 1)
  // Resolve the initial fit during layout, before ResizeObserver delivers its first width.
  const containerZoom = CSS.supports('zoom', 'min(1, round(nearest, 100cqi, 1px) / 1px)')
  const zoom = $derived(containerZoom && available === undefined ? `min(1, round(nearest, 100cqi, 1px) / ${totalWidth}px)` : scale)

  // Scale the painted keys during a resize, then rasterize the labels at their final zoom.
  function fit(node: HTMLElement) {
    let previous = 0
    let timer: ReturnType<typeof setTimeout>
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry!.contentRect.width)
      if (!width || width === previous) return
      available = width
      if (previous && !stacked.current && width < fullWidth) {
        resizing = true
        clearTimeout(timer)
        timer = setTimeout(() => (resizing = false), 64)
      }
      previous = width
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }
</script>

{#snippet keyMini(code: HidKeyCode, w = 1, h = 1, wide = false)}
  {@const legend = hidLegend(code)}
  <MiniKey
    label={code === 'KpMinus' ? '−' : code === 'NumLock' ? 'Num' : code === 'Application' ? 'App' : legend.label === 'Gui' ? 'GUI' : legend.label}
    side={legend.qualifier === 'left' ? 'L' : legend.qualifier === 'right' ? 'R' : undefined}
    width={wide ? 41 : span(w)}
    height={span(h)}
    current={current === code}
    title={hidName(code)}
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

<div class='basic-keyboard' data-scaling={scaling || undefined} {@attach fit}>
  <div class='flex justify-center' style:height={scaling ? `${span(MAIN_ROWS.length) * scale}px` : undefined}>
    <div
      class='basic-layout'
      data-stacked={stacked.current || undefined}
      style:zoom={scaling ? 1 : zoom}
      style:transform={scaling ? `scale(${scale})` : undefined}
      style:width='{totalWidth}px'
      style:column-gap='{GAP}px'
    >
      {@render block(MAIN_ROWS)}
      <div class='basic-auxiliary'>
        {@render block(NAV_CLUSTER, true)}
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
      </div>
    </div>
  </div>
</div>
