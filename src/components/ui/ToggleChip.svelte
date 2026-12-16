<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { aimKey } from '../../lib/key-reflection'

  interface Props {
    pressed: boolean
    title?: string
    mono?: boolean
    onclick: () => void
    children: Snippet
  }

  const { pressed, title, mono = false, onclick, children }: Props = $props()
</script>

<button
  class={[`
    key-parameter inline-flex h-[26px] flex-none items-center justify-center
    gap-1 px-2 text-xs font-medium
  `, mono && `font-mono`]}
  type='button'
  aria-pressed={pressed}
  aria-label={title}
  onpointerenter={aimKey}
  onpointermove={aimKey}
  onpointerdown={aimKey}
  {onclick}
>
  {@render children()}
</button>
