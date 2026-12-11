<script lang='ts'>
  import type { DeviceCapabilities, KeyAction, Rect } from '../rynk'
  import Icon from '@iconify/svelte'
  import { keyContour } from '../lib/key-contour'
  import { aimKey } from '../lib/key-reflection'
  import { keyActionText } from '../lib/keycode'
  import { capFontSize, capLegend } from '../lib/legend'
  import { tapHoldProfileId } from '../lib/morse-profiles'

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
    /// Marks a key that overrides the layer beneath it.
    overridden?: boolean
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
    overridden = false,
    dragOver = false,
    pressed = false,
    onclick,
    ondropaction,
    ondragstate,
  }: Props = $props()

  const profileId = $derived(tapHoldProfileId(action))
  const legend = $derived(capLegend(action, caps))
  const transparent = $derived(action === 'Transparent' || action === 'No')
  // The design's flat cap: gap scales with the unit, corners at a fifth of it.
  const pad = $derived(Math.max(2.5, unit * 0.05))
  const radius = $derived(Math.max(3, unit * 0.2))
  const faces = $derived([rect, rect2].filter(r => r !== undefined))
</script>

<div
  class='absolute size-0'
  style:left='{(rect.x - originX) * unit}px'
  style:top='{(rect.y - originY) * unit}px'
  style:transform='rotate({rotation}deg)'
  style:z-index={selected ? 3 : rotation ? 2 : 1}
>
  {#each faces as face, i (i)}
    {@const width = Math.max(1, face.w * unit - pad * 2)}
    {@const height = Math.max(1, face.h * unit - pad * 2)}
    <div
      class='absolute box-border'
      style:left='{(face.x - rect.x - face.w / 2) * unit + pad}px'
      style:top='{(face.y - rect.y - face.h / 2) * unit + pad}px'
      style:width='{width}px'
      style:height='{height}px'
    >
      <button
        class={[`
          key-surface flex size-full flex-col items-center justify-center
          gap-0.5 leading-none
        `, transparent && !selected && `text-muted-foreground`]}
        style:--key-radius='{radius}px'
        style:--key-shape={keyContour(width, height)}
        data-contour='physical'
        type='button'
        aria-label={profileId === undefined ? keyActionText(action) : `${keyActionText(action)}, Profile ${profileId}`}
        data-drop={dragOver || undefined}
        data-live={pressed || undefined}
        onpointermove={aimKey}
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
          {#if legend.icon}
            <Icon icon={legend.icon} width={19} height={19} class='
              pointer-events-none
            ' />
          {:else}
            <span
              class='
                pointer-events-none max-w-[94%] truncate px-px text-center
                leading-[1.12] font-medium
              '
              style:font-size='{capFontSize(legend.main, unit)}px'
              style:letter-spacing={legend.main.length > 3 ? '-0.01em' : '0.01em'}
            >{legend.main}</span>
          {/if}
          {#if legend.tag}
            <span
              class='
                pointer-events-none max-w-[92%] truncate text-muted-foreground
              '
              style:font-size='{Math.max(7, unit * 0.15)}px'
            >{legend.tag}</span>
          {/if}
          {#if profileId !== undefined}
            <span
              class='
                pointer-events-none max-w-[92%] truncate text-muted-foreground
                tabular-nums
              '
              style:font-size='{Math.max(7, unit * 0.145)}px'
              aria-hidden='true'
            >@profile {profileId}</span>
          {/if}
          {#if overridden && !selected}
            <span class='
              absolute top-1 right-[5px] size-[4.5px] rounded-full bg-brand
            '></span>
          {/if}
        {/if}
      </button>
    </div>
  {/each}
</div>
