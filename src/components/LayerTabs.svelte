<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { RadioGroup } from 'bits-ui'

  interface Props {
    count: number
    layer: number
    defaultLayer?: number
    onselect: (layer: number) => void
  }

  const { count, layer, defaultLayer, onselect }: Props = $props()
</script>

<div class='flex min-w-0 items-center gap-2'>
  <span class='text-xs text-muted-foreground'>Layer</span>
  <RadioGroup.Root
    class='noscroll flex min-w-0 gap-1 overflow-x-auto p-0.5'
    orientation='horizontal'
    aria-label='Editing layer'
    bind:value={() => String(layer), v => onselect(Number(v))}
  >
    {#each { length: count } as _, i (i)}
      <RadioGroup.Item
        class='desktop-hover desktop-tab gap-1 tabular-nums'
        value={String(i)}
        aria-label='Layer {i}{defaultLayer === i ? ', default' : ''}'
      >
        {i}
        {#if i === defaultLayer}
          <Icon icon='lucide:star' class='fill-[#ffc553] text-[#8e6323]' width={11} height={11} />
        {/if}
      </RadioGroup.Item>
    {/each}
  </RadioGroup.Root>
</div>
