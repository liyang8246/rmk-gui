<script lang='ts'>
  import type { DeviceCapabilities, KeyAction, Rect } from '../rynk'
  import Icon from '@iconify/svelte'
  import { aimKey, keySurface } from '../lib/key-reflection'
  import { keyActionText } from '../lib/keycode'
  import { capLegend } from '../lib/legend'
  import { tapHoldProfileId } from '../lib/morse-profiles'

  import { theme } from '../lib/theme.svelte'

  interface Props {
    action: KeyAction
    /// Only for naming `User` keys, whose meaning shifts with `num_ble_profiles`.
    caps?: DeviceCapabilities
    /// Key-unit geometry in the layout's own frame; `rect2` draws the second
    /// face of an ISO-style key, which rotates with the first.
    rect: Rect
    rect2?: Rect
    rotation: number
    /// Layout origin, so the cap can place itself against the board's box.
    originX: number
    originY: number
    unit: number
    selected?: boolean
    tested?: boolean
    dragOver?: boolean
    /// Physically held right now — the tester's live highlight.
    pressed?: boolean
    onclick?: () => void
    ondropaction?: () => void
    ondragstate?: (over: boolean) => void
  }

  const {
    action,
    caps,
    rect,
    rect2,
    rotation,
    originX,
    originY,
    unit,
    selected = false,
    tested = false,
    dragOver = false,
    pressed = false,
    onclick,
    ondropaction,
    ondragstate,
  }: Props = $props()

  const profileId = $derived(tapHoldProfileId(action))
  const legend = $derived(capLegend(action, caps))
  const transparent = $derived(action === 'Transparent' || action === 'No')
  const pad = $derived(Math.min(2.25, unit * 0.125))
  const macro = $derived(/^Macro (\d+)$/.exec(legend.main))
  const main = $derived(macro ? 'Macro' : legend.main)
  const detail = $derived(macro?.[1] ?? legend.tag)
  const side = $derived(legend.tag === 'L' || legend.tag === 'R' ? legend.tag : undefined)
  const state = $derived(dragOver ? 'drag' : selected || pressed ? 'target' : 'rest')
  const iconSize = $derived(legend.tag?.startsWith('Hold ') ? 16 : legend.main === 'Space' ? 22 : legend.icon?.startsWith('rmk:arrow') ? 17 : 21)
  const faces = $derived([rect, rect2].filter(r => r !== undefined))
</script>

{#each faces as face, i (i)}
  {@const width = Math.max(1, face.w * unit - pad * 2)}
  {@const height = Math.max(1, face.h * unit - pad * 2)}
  <button
    class={['key-surface physical-key', transparent && !selected && `
      text-muted-foreground
    `]}
    style:left='{(rect.x - originX) * unit}px'
    style:top='{(rect.y - originY) * unit}px'
    style:width='{width}px'
    style:height='{height}px'
    style:transform='translate(-50%, -50%) rotate({rotation}deg) translate({(face.x - rect.x) * unit}px, {(face.y - rect.y) * unit}px)'
    style:z-index={selected ? 3 : rotation ? 2 : 1}
    style:--key-rotation='{rotation}deg'
    style:--key-scale={Math.min(1, width / 49, height / (profileId !== undefined ? 54 : legend.tag ? 40 : 29))}
    style:--key-image={keySurface(width, height, true, rotation, state, theme.accent)}
    data-contour='physical'
    data-sign={legend.icon?.startsWith('rmk:key-') || undefined}
    data-rotation={rotation}
    data-width={width}
    data-height={height}
    data-legend={legend.main}
    data-profile={profileId}
    data-side={side}
    data-role={detail?.startsWith('Hold ') ? 'hold' : detail?.startsWith('+ ') ? 'chord' : undefined}
    data-state={state}
    type='button'
    aria-label={profileId === undefined ? keyActionText(action) : `${keyActionText(action)}, Profile ${profileId}`}
    data-drop={dragOver || undefined}
    data-live={pressed || undefined}
    onpointerenter={aimKey}
    onpointermove={aimKey}
    onpointerdown={aimKey}
    tabindex={i === 0 ? 0 : -1}
    aria-pressed={selected}
    {onclick}
    ondragover={(e) => {
      if (!ondropaction) return
      e.preventDefault()
      ondragstate?.(true)
    }}
    ondragleave={() => ondragstate?.(false)}
    ondrop={(e) => {
      if (!ondropaction) return
      e.preventDefault()
      ondragstate?.(false)
      ondropaction()
    }}
  >
    <span class='key-glass' aria-hidden='true'></span>
    {#if i === 0}
      <span class='key-engraving'>
        {#if legend.icon}
          <Icon icon={legend.icon} width={iconSize} height={iconSize} />
        {:else}
          <span class={['key-letter', main.length > 1 && 'key-word', (main.length > 6 || legend.main === 'Caps Word') && `
            key-long
          `]}>{main}</span>
        {/if}
        {#if detail && !side}
          <span class='key-detail'>
            {#if detail.startsWith('Hold ')}<small>Hold</small> {detail.slice(5)}{:else}{detail}{/if}
          </span>
        {/if}
        {#if tested && !selected && !pressed}
          <span class='tested-dot' aria-hidden='true'></span>
        {/if}
      </span>
      {#if side}<span class='key-side' aria-hidden='true'>{side}</span>{/if}
      {#if profileId !== undefined}
        <span class='key-profile' aria-hidden='true'>@profile {profileId}</span>
      {/if}
    {/if}
  </button>
{/each}
