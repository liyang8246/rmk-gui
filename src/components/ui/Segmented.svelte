<script lang='ts' generics='T extends string'>
  import Icon from '@iconify/svelte'
  import { RadioGroup } from 'bits-ui'
  import { revealActiveTab } from '../../lib/active-tab'

  interface Item {
    value: T
    label: string
    icon?: string
  }

  interface Props {
    items: Item[]
    value: T
    /// Stretch each segment to fill the track, as the USB/BLE switches do.
    fill?: boolean
    height?: number
    disabled?: boolean
    onchange: (value: T) => void
  }

  const { items, value, fill = false, height = 30, disabled = false, onchange }: Props = $props()
</script>

<!-- A radio group rather than a row of buttons: exactly one segment is on,
     and the arrow keys walk the track. The binding stays a function pair so
     the pressed segment is whatever `value` confirms, not the last click. -->
<RadioGroup.Root
  class={[
    'flex items-center gap-1',
    disabled && 'opacity-45',
    fill && 'w-full',
  ]}
  onmousedown={event => event.preventDefault()}
  orientation='horizontal'
  bind:value={() => value, v => onchange(v as T)}
  {disabled}
>
  {#each items as item (item.value)}
    <RadioGroup.Item
      class={[`desktop-tab`, fill && `flex-1`]}
      style='height: {height}px'
      value={item.value}
    >
      <span class='desktop-hover tab-face' {@attach value === item.value ? revealActiveTab : undefined}>
        {#if item.icon}
          <Icon icon={item.icon} width={15} height={15} />
        {/if}
        <span class='tab-caption' data-caption={item.label}><span>{item.label}</span></span>
      </span>
    </RadioGroup.Item>
  {/each}
</RadioGroup.Root>
