<script lang='ts'>
  import Icon from './Icon.svelte'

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
    onchange: (value: string) => void
  }

  const { items, value, label, prefix, swatch, placeholder = '', onchange }: Props = $props()
  const current = $derived(items.find(i => i.value === value)?.label ?? (value || placeholder))
  const alignEnd = $derived(Boolean(placeholder || swatch || (prefix && label !== 'Profile')))

  const menuId = $props.id()
  let open = $state(false)
  let highlighted = $state(-1)
  let triggerEl: HTMLButtonElement | undefined

  function attachTrigger(node: HTMLButtonElement) {
    triggerEl = node
    return () => {
      if (triggerEl === node) triggerEl = undefined
    }
  }

  function openMenu() {
    open = true
    const idx = items.findIndex(i => i.value === value)
    highlighted = idx >= 0 ? idx : 0
  }

  function closeMenu(refocus = false) {
    open = false
    highlighted = -1
    if (refocus) triggerEl?.focus({ preventScroll: true })
  }

  function pick(next: string) {
    closeMenu(true)
    onchange(next)
  }

  function placeMenu(node: HTMLDivElement) {
    document.body.appendChild(node)

    const position = () => {
      if (!triggerEl) return
      const rect = triggerEl.getBoundingClientRect()
      const pad = 20
      const padBottom = 24
      const offset = 5
      node.style.setProperty('--bits-select-anchor-width', `${rect.width}px`)
      const below = window.innerHeight - rect.bottom - offset - padBottom
      const above = rect.top - offset - pad
      const flip = below < 140 && above > below
      const avail = Math.max(80, flip ? above : below)
      node.style.setProperty('--bits-select-content-available-height', `${avail}px`)
      node.style.position = 'fixed'
      const width = node.offsetWidth
      const height = Math.min(node.scrollHeight, avail)
      let left = alignEnd ? rect.right - width : rect.left
      left = Math.max(pad, Math.min(left, window.innerWidth - width - pad))
      const top = flip ? Math.max(pad, rect.top - offset - height) : rect.bottom + offset
      node.style.left = `${Math.round(left)}px`
      node.style.top = `${Math.round(top)}px`
    }

    position()
    node.focus({ preventScroll: true })

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && (node.contains(target) || triggerEl?.contains(target))) return
      closeMenu()
    }
    const onResize = () => position()

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onResize, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onResize, true)
      node.remove()
    }
  }

  function onTriggerKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openMenu()
    }
  }

  function onMenuKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu(true)
    }
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      highlighted = (highlighted + 1) % items.length
    }
    else if (event.key === 'ArrowUp') {
      event.preventDefault()
      highlighted = (highlighted - 1 + items.length) % items.length
    }
    else if (event.key === 'Home') {
      event.preventDefault()
      highlighted = 0
    }
    else if (event.key === 'End') {
      event.preventDefault()
      highlighted = items.length - 1
    }
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const item = items[highlighted]
      if (item) pick(item.value)
    }
    else if (event.key === 'Tab') {
      closeMenu()
    }
  }
</script>

<button
  type='button'
  class={['desktop-hover select-control', prefix && 'profile-select', placeholder && `
    add-command
  `, swatch && 'accent-select']}
  aria-label={label}
  aria-haspopup='listbox'
  aria-controls={open ? menuId : undefined}
  aria-expanded={open}
  data-state={open ? 'open' : 'closed'}
  onclick={() => open ? closeMenu() : openMenu()}
  onkeydown={onTriggerKeydown}
  {@attach attachTrigger}
>
  {#if placeholder}<Icon icon='rmk:plus' width={14} />{/if}
  {#if prefix}<span class='select-prefix'>{prefix}</span>{/if}
  {#if swatch}<i class='theme-swatch' style:background={swatch}></i>{/if}
  <span class='truncate'>{prefix && current.startsWith(`${prefix} `) ? current.slice(prefix.length + 1) : current}</span>
  <Icon icon='rmk:chevron-down' width={13} />
</button>

{#if open}
  <div
    class='select-menu p-[5px]'
    id={menuId}
    role='listbox'
    aria-activedescendant={items[highlighted] ? `${menuId}-${highlighted}` : undefined}
    tabindex={-1}
    aria-label={label}
    data-swatch={swatch || undefined}
    data-profile={prefix || undefined}
    data-commands={placeholder || undefined}
    onkeydown={onMenuKeydown}
    {@attach placeMenu}
  >
    {#each items as item, idx (item.value)}
      {@const selected = item.value === value}
      <div
        id='{menuId}-{idx}'
        role='option'
        {@attach idx === highlighted ? node => node.scrollIntoView({ block: 'nearest' }) : undefined}
        tabindex={-1}
        aria-selected={selected}
        data-highlighted={idx === highlighted || undefined}
        data-manage={item.value === 'manage' || undefined}
        class='menu-option'
        onpointermove={() => { if (highlighted !== idx) highlighted = idx }}
        onclick={() => pick(item.value)}
        onkeydown={onMenuKeydown}
      >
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
      </div>
    {/each}
  </div>
{/if}
