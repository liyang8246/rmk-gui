<script lang='ts'>
  import type { DeviceCapabilities, KeyAction, Rect } from '../rynk'
  import { aimKey } from '../lib/key-reflection'
  import { keyActionText } from '../lib/keycode'
  import { capLegend } from '../lib/legend'
  import { tapHoldProfileId } from '../lib/morse-profiles'
  import KeyGlyph from './KeyGlyph.svelte'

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
    selected?: boolean
    tested?: boolean
    dragOver?: boolean
    /// Physically held right now — the tester's live highlight.
    pressed?: boolean
    onclick?: () => void
    onpress?: (pointerId: number) => void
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
    selected = false,
    tested = false,
    dragOver = false,
    pressed = false,
    onclick,
    onpress,
    ondropaction,
    ondragstate,
  }: Props = $props()

  const profileId = $derived(tapHoldProfileId(action))
  const legend = $derived(capLegend(action, caps))
  const transparent = $derived(action === 'Transparent' || action === 'No')
  const macro = $derived(legend.tag ? null : /^Macro (\d+)$/.exec(legend.main))
  const main = $derived(macro ? 'Macro' : legend.main)
  const detail = $derived(macro?.[1] ?? legend.tag)
  const state = $derived(dragOver ? 'drag' : selected || pressed ? 'target' : 'rest')
  const iconSize = $derived(legend.tag?.startsWith('Hold ') ? 16 : legend.main === 'Space' ? 22 : legend.icon?.startsWith('rmk:arrow') ? 17 : 21)
  const faces = $derived([rect, rect2].filter(r => r !== undefined))
</script>

{#each faces as face, i (i)}
  <button
    class={['key-surface physical-key', transparent && !selected && `
      text-muted-foreground
    `]}
    style:--key-x={rect.x - originX}
    style:--key-y={rect.y - originY}
    style:--key-w={face.w}
    style:--key-h={face.h}
    style:--offset-x={i ? face.x - rect.x : undefined}
    style:--offset-y={i ? face.y - rect.y : undefined}
    style:--key-rotation='{rotation}deg'
    style:--legend-height={profileId !== undefined ? 54 : legend.tag ? 40 : 29}
    style:z-index={selected ? 3 : rotation ? 2 : 1}
    data-sign={legend.icon?.startsWith('rmk:key-') || undefined}
    data-rotation={rotation}
    data-legend={legend.main}
    data-profile={profileId}
    data-side={legend.side}
    data-role={detail?.startsWith('Hold ') ? 'hold' : detail?.startsWith('+ ') ? 'chord' : undefined}
    data-state={state}
    type='button'
    aria-label={profileId === undefined ? keyActionText(action) : `${keyActionText(action)}, Profile ${profileId}`}
    data-drop={dragOver || undefined}
    data-live={pressed || undefined}
    onpointerenter={aimKey}
    onpointermove={aimKey}
    onpointerdown={(event) => {
      aimKey(event)
      if (event.button === 0) onpress?.(event.pointerId)
    }}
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
    {#if i === 0}
      <span class='key-engraving'>
        {#if legend.icon}
          <KeyGlyph icon={legend.icon} size={iconSize} />
        {:else}
          <span class={['key-letter', main.length > 1 && 'key-word', (main.length > 6 || legend.main === 'Caps Word') && `
            key-long
          `]}>{main}</span>
        {/if}
        {#if detail}
          <span class='key-detail'>
            {#if detail.startsWith('Hold ')}<small>Hold</small> {detail.slice(5)}{:else}{detail}{/if}
          </span>
        {/if}
        {#if tested && !selected && !pressed}
          <span class='tested-dot' aria-hidden='true'></span>
        {/if}
      </span>
      {#if legend.side}<span class='key-side' aria-hidden='true'>{legend.side}</span>{/if}
      {#if profileId !== undefined}
        <span class='key-profile' aria-hidden='true'>Profile {profileId}</span>
      {/if}
    {/if}
  </button>
{/each}
