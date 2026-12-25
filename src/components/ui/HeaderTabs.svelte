<script lang='ts' generics='T extends string'>
  import { RadioGroup } from 'bits-ui'

  interface Item {
    value: T
    label: string
  }

  interface Props {
    items: readonly Item[]
    value: T
    label: string
    onchange: (value: T) => void
  }

  const { items, value, label, onchange }: Props = $props()
</script>

<RadioGroup.Root
  class='header-seg'
  aria-label={label}
  orientation='horizontal'
  onmousedown={event => event.preventDefault()}
  bind:value={() => value, v => onchange(v as T)}
>
  {#each items as item (item.value)}
    <RadioGroup.Item class='header-seg-item' value={item.value}>
      <span class='tab-caption' data-caption={item.label}><span>{item.label}</span></span>
    </RadioGroup.Item>
  {/each}
</RadioGroup.Root>
