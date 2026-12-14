<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { Select } from 'bits-ui'

  interface Item {
    value: string
    label: string
  }

  interface Props {
    items: Item[]
    value: string
    label: string
    prefix?: string
    placeholder?: string
    swatch?: string
    plain?: boolean
    scope?: boolean
    onchange: (value: string) => void
  }

  const { items, value, label, prefix, swatch, plain = false, scope = false, placeholder = '', onchange }: Props = $props()
  const current = $derived(items.find(i => i.value === value)?.label ?? (value || placeholder))
</script>

<Select.Root
  type='single'
  allowDeselect={false}
  bind:value={() => value, v => onchange(v)}
  {items}
>
  <Select.Trigger
    class={['desktop-hover select-control', prefix && 'profile-select', placeholder && `
      add-command
    `, swatch && 'accent-select', plain && 'plain-select']}
    aria-label={label}
  >
    {#if placeholder}<Icon icon='rmk:plus' width={14} />{/if}
    {#if prefix}<span class='select-prefix'>{prefix}</span>{/if}
    {#if swatch}<i class='theme-swatch' style:background={swatch}></i>{/if}
    <span class='truncate'>{prefix && current.startsWith(`${prefix} `) ? current.slice(prefix.length + 1) : current}</span>
    {#if !plain}<Icon icon='rmk:chevron-down' width={prefix || placeholder ? 12 : 13} />{/if}
  </Select.Trigger>
  <Select.Portal>
    <Select.Content
      class='select-menu'
      sideOffset={scope ? 4 : swatch ? 5 : 7}
      alignOffset={scope ? -12.5 : 0}
      data-scope={scope || undefined}
      data-swatch={swatch || undefined}
      align={placeholder || swatch || (prefix && label !== 'Profile') ? 'end' : 'start'}
      data-profile={prefix || undefined}
      data-commands={placeholder || undefined}
      collisionPadding={{ left: 20, right: 20, top: 20, bottom: 24 }}
    >
      <Select.Viewport class='p-[5px]'>
        {#each items as item (item.value)}
          <Select.Item
            data-manage={item.value === 'manage' || undefined}
            class='desktop-hover menu-option'
            value={item.value}
            label={item.label}
          >
            {#snippet children({ selected })}
              {#if !placeholder && !prefix}
                <span class='menu-check'>
                  {#if selected}<Icon icon='rmk:check' width={13} />{/if}
                </span>
              {/if}
              {#if swatch}
                {#if item.value === 'custom'}
                  <Icon icon='rmk:sliders-horizontal' width={10} />
                {:else}
                  <i class='theme-swatch' style:background={item.value}></i>
                {/if}
              {/if}
              {item.label}
              {#if item.value === 'manage'}<Icon icon='lucide:arrow-up-right' width={12} />{/if}
            {/snippet}
          </Select.Item>
        {/each}
      </Select.Viewport>
    </Select.Content>
  </Select.Portal>
</Select.Root>
