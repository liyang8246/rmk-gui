<script lang='ts'>
  import { revealActiveTab } from '../lib/active-tab'
  import Icon from './ui/Icon.svelte'
  import RadioGroup from './ui/RadioGroup.svelte'
  import RadioItem from './ui/RadioItem.svelte'

  interface Props {
    count: number
    layer: number
    defaultLayer?: number
    onselect: (layer: number) => void
  }

  const { count, layer, defaultLayer, onselect }: Props = $props()

  function scrollLayers(event: WheelEvent) {
    if (event.deltaX || event.shiftKey || event.ctrlKey || event.metaKey) return
    const strip = event.currentTarget as HTMLElement
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? strip.clientWidth : 1
    const previous = strip.scrollLeft
    strip.scrollLeft += event.deltaY * unit
    if (strip.scrollLeft !== previous) event.preventDefault()
  }
</script>

<div class='layer-tabs'>
  <span class='layer-label'>Layer</span>
  <RadioGroup
    class='layer-strip noscroll'
    onmousedown={event => event.preventDefault()}
    orientation='horizontal'
    onwheel={scrollLayers}
    aria-label='Editing layer'
    bind:value={() => String(layer), v => onselect(Number(v))}
  >
    {#each { length: count } as _, i (i)}
      <RadioItem
        class='desktop-tab'
        value={String(i)}
        aria-label='Layer {i}{defaultLayer === i ? ', default' : ''}'
      >
        <span class='desktop-hover tab-face' {@attach layer === i ? revealActiveTab : undefined}>
          {i}
          {#if i === defaultLayer}
            <Icon icon='rmk:star' class='default-layer' width={11} height={11} />
          {/if}
        </span>
      </RadioItem>
    {/each}
  </RadioGroup>
</div>
