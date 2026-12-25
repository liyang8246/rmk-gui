<script lang='ts'>
  import Icon from '@iconify/svelte'
  import { Select } from 'bits-ui'

  interface Item {
    value: string
    label: string
  }

  interface Props {
    id?: string
    items: Item[]
    value: string
    label: string
    prefix?: string
    placeholder?: string
    swatch?: string
    onchange: (value: string) => void
  }

  const { id, items, value, label, prefix, swatch, placeholder = '', onchange }: Props = $props()
  const current = $derived(items.find(i => i.value === value)?.label ?? (value || placeholder))
  let open = $state(false)
  let pointer = false
</script>

<Select.Root
  type='single'
  allowDeselect={false}
  bind:open
  bind:value={() => value, v => onchange(v)}
  {items}
>
  <Select.Trigger
    {id}
    class={['desktop-hover select-control', prefix && 'profile-select', placeholder && `
      add-command
    `, swatch && 'accent-select']}
    aria-label={label}
    onpointerdown={() => { pointer = true }}
    onclick={() => {
      if (!pointer) open = !open
      pointer = false
    }}
  >
    {#if placeholder}<Icon icon='rmk:plus' width={14} />{/if}
    {#if prefix}<span class='select-prefix'>{prefix}</span>{/if}
    {#if swatch}<i class='theme-swatch' style:background={swatch}></i>{/if}
    <span class='truncate'>{prefix && current.startsWith(`${prefix} `) ? current.slice(prefix.length + 1) : current}</span>
    <Icon icon='rmk:chevron-down' width={13} />
  </Select.Trigger>
  <Select.Portal>
    <Select.Content
      class='select-menu'
      sideOffset={5}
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
            class='menu-option'
            value={item.value}
            label={item.label}
          >
            {#snippet children({ selected })}
              {#if !placeholder && item.value !== 'manage'}
                <span class='menu-check' aria-hidden='true'>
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
