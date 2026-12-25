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
    items: readonly Item[]
    value: T
    label?: string
    variant?: 'tabs' | 'capsule' | 'compact'
    disabled?: boolean
    onchange: (value: T) => void
  }

  const { items, value, label, variant = 'tabs', disabled = false, onchange }: Props = $props()
  const capsule = $derived(variant !== 'tabs')
</script>

<!-- Function binding keeps the active segment driven by confirmed `value`. -->
<RadioGroup.Root
  class={[
    capsule ? 'capsule-track' : 'flex items-center gap-1',
    variant === 'compact' && 'capsule-compact',
    disabled && 'opacity-45',
  ]}
  aria-label={label}
  orientation='horizontal'
  {disabled}
  onmousedown={event => event.preventDefault()}
  bind:value={() => value, v => onchange(v as T)}
>
  {#each items as item (item.value)}
    <RadioGroup.Item class={capsule ? 'capsule-tab' : 'desktop-tab'} value={item.value}>
      {#if capsule}
        {#if item.icon}<Icon icon={item.icon} width={13} height={13} />{/if}
        <span class='tab-caption' data-caption={item.label}><span>{item.label}</span></span>
      {:else}
        <span class='desktop-hover tab-face' {@attach value === item.value ? revealActiveTab : undefined}>
          <span class='tab-caption' data-caption={item.label}><span>{item.label}</span></span>
        </span>
      {/if}
    </RadioGroup.Item>
  {/each}
</RadioGroup.Root>
