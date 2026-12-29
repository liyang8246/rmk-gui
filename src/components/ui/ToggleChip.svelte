<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { aimKey } from '../../lib/key-reflection'

  interface Props {
    pressed: boolean
    onclick: () => void
    children: Snippet
  }

  const { pressed, onclick, children }: Props = $props()
</script>

<button
  class='
    key-parameter inline-flex h-[26px] flex-none items-center justify-center
    gap-1 px-2 text-xs font-medium
  '
  type='button'
  aria-pressed={pressed}
  onpointerenter={aimKey}
  onpointermove={aimKey}
  onpointerdown={aimKey}
  {onclick}
>
  {@render children()}
</button>
