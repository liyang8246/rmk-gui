<script module lang='ts'>
  import type { CatalogGroup } from '../lib/keycatalog'
  import { catalog } from '../lib/catalog.svelte'
  import { keyGlyph } from '../lib/icons'
  import { actionCatalog } from '../lib/keycatalog'
  import { lazy } from '../lib/lazy'
  import { pickerBindingLabel, pickerIcon } from '../lib/legend'
  import { basicExtras, pickerGroups, pickerLabel, pickerWidth } from '../lib/picker-groups'
  import { keyboardStore } from '../stores'

  // The dock and dialogs share the device's actions, but each picker filters its own choices.
  const caps = $derived(keyboardStore.device?.capabilities)
  const morseSlots = $derived(keyboardStore.config?.morses.length ?? 0)
  const readOnlyMacros = $derived(caps?.macros_writable ? undefined : keyboardStore.config?.macros)
  const available = $derived(pickerGroups(actionCatalog(caps, catalog.hid, morseSlots, readOnlyMacros)).filter(g => g.entries.length))
  const extras = $derived(basicExtras(available))

  const advancedBuilder = lazy(() => import('./AdvancedBuilder.svelte').then(m => m.default))
  const layerPicker = lazy(() => import('./LayerPicker.svelte').then(m => m.default))

  function escAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  }

  function escText(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  }

  const extraHtmlCache = new WeakMap<CatalogGroup[], string>()

  function extraRowsHtml(groupsList: CatalogGroup[]): string {
    let html = extraHtmlCache.get(groupsList)
    if (html !== undefined) return html
    html = ''
    for (const row of groupsList) {
      html += `<section class="picker-group"><h3>${escText(row.name)}</h3><div class="picker-key-row">`
      for (const entry of row.entries) {
        const label = pickerLabel(entry)
        const width = pickerWidth(label)
        const icon = label === 'Shift' ? 'rmk:key-shift' : pickerIcon(entry.action)
        const glyph = icon ? keyGlyph(icon) : undefined
        const iconSize = icon === 'rmk:key-space' ? 22 : icon?.startsWith('rmk:arrow') ? 14 : 16
        const title = entry.title ?? entry.label
        const attrs = [
          'class="key-surface candidate-key"',
          width !== 33 ? `style="width:${width}px"` : '',
          'type="button"',
          `aria-label="${escAttr(title)}"`,
          glyph ? `title="${escAttr(title)}"` : '',
          'data-candidate=""',
          `data-entry-id="${escAttr(entry.id)}"`,
          icon?.startsWith('rmk:key-') ? 'data-sign="true"' : '',
          'data-state="rest"',
          `data-legend="${escAttr(label)}"`,
          'draggable="true"',
        ].filter(Boolean).join(' ')
        let body: string
        if (glyph) {
          const tr = glyph.transform ? ` transform="${glyph.transform}"` : ''
          const sw = glyph.strokeWidth !== undefined ? ` stroke-width="${glyph.strokeWidth}"` : ''
          body = `<span class="key-engraving"><svg aria-hidden="true" role="img" width="${iconSize}" height="${iconSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="${glyph.path}"${tr}${sw}/></svg></span>`
        }
        else {
          const cls = label.length > 1 ? 'key-engraving key-letter key-word' : 'key-engraving key-letter'
          body = `<span class="${cls}">${escText(label)}</span>`
        }
        html += `<button ${attrs}>${body}</button>`
      }
      html += '</div></section>'
    }
    extraHtmlCache.set(groupsList, html)
    return html
  }
</script>

<script lang='ts'>
  import type { CatalogEntry } from '../lib/keycatalog'
  import type { ProfileView } from '../lib/screens.svelte'
  import type { HidKeyCode, KeyAction } from '../rynk'
  import { prefersReducedMotion } from 'svelte/motion'
  import { sameTrigger } from '../lib/action-eq'
  import { revealActiveTab } from '../lib/active-tab'
  import { drag } from '../lib/drag.svelte'
  import { aimKeyNode } from '../lib/key-reflection'
  import { asAction, asHidKey } from '../lib/keycatalog'
  import { sameKeyAction } from '../lib/keycode'
  import { categoryRows, indexPicker } from '../lib/picker-groups'
  import KeyboardBasic from './KeyboardBasic.svelte'
  import Icon from './ui/Icon.svelte'
  import IconBtn from './ui/IconBtn.svelte'
  import RadioGroup from './ui/RadioGroup.svelte'
  import RadioItem from './ui/RadioItem.svelte'

  interface Props {
    onpick: (action: KeyAction, step?: boolean) => void
    trigger?: boolean
    hidOnly?: boolean
    actionOnly?: boolean
    macroOnly?: boolean
    panel?: boolean
    binding?: KeyAction
    target?: string
    onmanageprofile?: (view: ProfileView) => void
  }

  const { onpick, trigger = false, hidOnly = false, actionOnly = false, macroOnly = false, panel = false, binding, target, onmanageprofile }: Props = $props()

  const TABS = [
    { name: 'Basic', groups: ['Basic', 'Other'] },
    { name: 'Mapped', groups: [] },
    { name: 'Media', groups: ['Media'] },
    { name: 'Mouse', groups: ['Mouse'] },
    { name: 'System', groups: ['System'] },
    { name: 'Layer', groups: ['Layer'] },
    { name: 'Tap & Hold', groups: [] },
    { name: 'Modifiers', groups: [] },
    { name: 'Macros', groups: ['Macros'] },
    { name: 'Morse', groups: ['Morse'] },
    { name: 'One-shot', groups: ['One-shot'] },
    { name: 'Device', groups: ['Control', 'Wireless', 'Light'] },
  ] as const

  let group = $state<string>('Basic')
  let query = $state('')
  let editor = $derived<{ target?: string, slot: 'tap' | 'hold' }>({ target, slot: 'tap' })
  let body: HTMLDivElement
  let scrollFrame: number | undefined
  let strip: HTMLElement
  let overflow = $state(false)
  let hasPrevious = $state(false)
  let hasNext = $state(false)

  const groups = $derived.by(() => {
    if (!hidOnly && !actionOnly && !macroOnly) return available
    return available.map(g => ({ ...g, entries: g.entries.filter((entry) => {
      if (hidOnly) return entry.hid !== undefined
      const action = asAction(entry.action)
      return action !== null && !(macroOnly && typeof action === 'object' && 'TriggerMacro' in action)
    }) })).filter(g => g.entries.length)
  })
  const mapped = $derived.by<CatalogGroup[]>(() => {
    if (!trigger || group !== 'Mapped' || query.trim()) return []
    return (keyboardStore.config?.keymap ?? []).map((rows, layer) => {
      const entries: CatalogEntry[] = []
      for (const action of rows.flat()) {
        if (typeof action === 'string' || entries.some(e => sameTrigger(action, e.action))) continue
        entries.push({ id: `mapped-${layer}-${entries.length}`, label: pickerBindingLabel(action, caps), action })
      }
      return { name: `Layer ${layer}`, entries }
    }).filter(row => row.entries.length)
  })
  const entryById = $derived.by(() => {
    const map: Record<string, CatalogEntry> = Object.create(null)
    for (const g of [...groups, ...mapped]) {
      for (const e of g.entries) map[e.id] = e
    }
    return map
  })
  const tabs = $derived(TABS.filter(tab => tab.groups.length
    ? groups.some(g => (tab.groups as readonly string[]).includes(g.name))
    : tab.name === 'Mapped' ? trigger : !hidOnly && (tab.name === 'Modifiers' || (!actionOnly && !macroOnly))))
  const currentBinding = $derived(!panel ? binding : undefined)
  const extra = $derived(groups === available ? extras : basicExtras(groups))
  const needle = $derived(query.trim().toLowerCase().replace(/^(mo|df|pdf|tg|to|osl|loff|off)\s*(\d+)$/, '$1 $2').replace(/^off /, 'loff '))
  const building = $derived(group === 'Modifiers' || group === 'Tap & Hold')
  const searching = $derived(Boolean(needle) && !building)

  const current = $derived(TABS.find(t => t.name === group)?.groups ?? [])
  // Build the search index lazily only when the user actually types a query.
  let cachedSearchGroups: CatalogGroup[] | undefined
  let cachedSearchFn: ((term: string) => CatalogGroup[]) | undefined
  function runSearch(term: string): CatalogGroup[] {
    if (cachedSearchGroups !== groups || !cachedSearchFn) {
      cachedSearchGroups = groups
      cachedSearchFn = indexPicker(groups)
    }
    return cachedSearchFn(term)
  }

  const shown = $derived.by<CatalogGroup[]>(() => {
    if (needle) return runSearch(needle)
    return building ? groups : groups.filter(g => (current as readonly string[]).includes(g.name))
  })
  const presets = $derived.by(() => {
    if (searching || (group !== 'Macros' && group !== 'Morse')) return []
    const entries = shown.flatMap(g => g.entries)
    if (group !== 'Morse' || !keyboardStore.isDemo) return entries
    return entries.filter(({ action }) => typeof action === 'object' && 'Morse' in action && keyboardStore.config?.morses[action.Morse]?.actions.length)
  })
  const choices = $derived(!searching && group !== 'Basic' && !building && group !== 'One-shot' && group !== 'Macros' && group !== 'Morse' && group !== 'Layer'
    ? categoryRows(group, groups)
    : [])
  const layers = $derived(group === 'Layer' && !searching ? groups.find(g => g.name === 'Layer')?.entries ?? [] : [])

  function resetScroll() {
    if (scrollFrame !== undefined) return
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined
      body.scrollTo(0, 0)
    })
  }

  function attachScroll(node: HTMLDivElement) {
    body = node
    return () => {
      if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
    }
  }

  // Reuse the basic keys without leaving focus or drag targets in other categories.
  function parkBasicKeys(node: HTMLElement) {
    const stored = document.createDocumentFragment()
    stored.append(...node.childNodes)
    return () => node.append(stored)
  }

  function measureTabs(container: HTMLElement) {
    strip = container.querySelector<HTMLElement>('.picker-tabs')!
    const update = () => {
      const { scrollWidth, scrollLeft, clientWidth } = strip
      overflow = scrollWidth > container.clientWidth
      hasPrevious = scrollLeft > 1
      hasNext = scrollLeft + clientWidth < scrollWidth - 1
    }
    const observer = new ResizeObserver(update)
    observer.observe(container)
    observer.observe(strip)
    observer.observe(strip.firstElementChild!)
    strip.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      strip.removeEventListener('scroll', update)
    }
  }

  function scrollTabs(direction: number) {
    strip.scrollBy({ left: direction * strip.clientWidth * 0.8, behavior: prefersReducedMotion.current ? 'instant' : 'smooth' })
  }

  function selectGroup(name: string) {
    if (!name) return
    group = name
    query = ''
    editor = { target, slot: 'tap' }
    resetScroll()
  }

  function pickHid(code: HidKeyCode) {
    onpick({ Single: { Key: { Hid: code } } })
  }

  function entryButton(target: EventTarget | null): HTMLButtonElement | null {
    return target instanceof Element ? target.closest<HTMLButtonElement>('.candidate-key[data-entry-id]') : null
  }

  function onRowPointerOver(event: PointerEvent) {
    const btn = entryButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onRowPointerMove(event: PointerEvent) {
    const btn = entryButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onRowPointerDown(event: PointerEvent) {
    const btn = entryButton(event.target)
    if (btn) aimKeyNode(btn, event)
  }

  function onRowClick(event: MouseEvent) {
    const btn = entryButton(event.target)
    const id = btn?.dataset.entryId
    const entry = id ? entryById[id] : undefined
    if (entry) onpick(entry.action)
  }

  function mountExtraRows(node: HTMLDivElement) {
    node.innerHTML = extraRowsHtml(extra)
  }

  function syncExtraCurrent(node: HTMLDivElement) {
    const active = currentBinding
    const matchId = active
      ? extra.flatMap(g => g.entries).find(e => sameKeyAction(active, e.action))?.id
      : undefined
    const prev = node.querySelector<HTMLButtonElement>('[aria-current="true"]')
    if (prev && prev.dataset.entryId !== matchId) {
      prev.removeAttribute('aria-current')
      prev.dataset.state = 'rest'
    }
    if (matchId) {
      const next = node.querySelector<HTMLButtonElement>(`[data-entry-id="${CSS.escape(matchId)}"]`)
      if (next && next !== prev) {
        next.setAttribute('aria-current', 'true')
        next.dataset.state = 'match'
      }
    }
  }

  function onRowDragStart(event: DragEvent) {
    const btn = entryButton(event.target)
    const id = btn?.dataset.entryId
    const entry = id ? entryById[id] : undefined
    if (!btn || !entry) return
    drag.start(entry.action)
    btn.addEventListener('dragend', () => drag.end(), { once: true })
  }
</script>

{#snippet key(entry: CatalogEntry, highlight = '', label = pickerLabel(entry, highlight), width = pickerWidth(label))}
  {@const isCurrent = currentBinding !== undefined && (trigger ? sameTrigger(currentBinding, entry.action) : sameKeyAction(currentBinding, entry.action))}
  {@const hit = highlight ? label.toLowerCase().indexOf(highlight) : -1}
  {@const icon = highlight || group === 'Mapped' ? undefined : label === 'Shift' ? 'rmk:key-shift' : pickerIcon(entry.action)}
  {@const glyph = icon ? keyGlyph(icon) : undefined}
  {@const iconSize = icon === 'rmk:key-space' ? 22 : icon?.startsWith('rmk:arrow') ? 14 : 16}
  <button
    class='key-surface candidate-key'
    style={width === 33 ? undefined : `width:${width}px`}
    type='button'
    aria-label={entry.title ?? entry.label}
    aria-current={isCurrent || undefined}
    title={glyph ? (entry.title ?? entry.label) : undefined}
    data-candidate
    data-entry-id={entry.id}
    data-sign={icon?.startsWith('rmk:key-') || undefined}
    data-state={isCurrent ? 'match' : 'rest'}
    data-legend={label}
    draggable='true'
  >
    {#if glyph}
      <span class='key-engraving'>
        <svg aria-hidden='true' role='img' width={iconSize} height={iconSize} viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round'>
          <path d={glyph.path} transform={glyph.transform} stroke-width={glyph.strokeWidth} />
        </svg>
      </span>
    {:else if highlight && hit >= 0}
      <span class={['key-engraving key-letter', label.length > 1 && 'key-word']}>
        <span>{label.slice(0, hit)}<mark>{label.slice(hit, hit + highlight.length)}</mark>{label.slice(hit + highlight.length)}</span>
      </span>
    {:else}
      <span class={['key-engraving key-letter', label.length > 1 && 'key-word']}>{label}</span>
    {/if}
  </button>
{/snippet}

{#snippet rows(items: CatalogGroup[], compact = false, highlight = '')}
  <div class={['picker-groups', compact && 'picker-rows']}>
    {#each items as row (row.name)}
      <section class='picker-group'>
        <h3>{row.name}</h3>
        <div class='picker-key-row'>
          {#each row.entries as entry (entry.id)}
            {@render key(entry, highlight)}
          {/each}
        </div>
      </section>
    {/each}
  </div>
{/snippet}

<div class={['key-picker', panel && 'desktop-docked-picker']}>
  <div class='picker-header'>
    <div class='picker-strip' {@attach measureTabs}>
      {#if overflow}
        <IconBtn icon='rmk:chevron-right' class='rotate-180' title='Previous categories' size={24} disabled={!hasPrevious} onclick={() => scrollTabs(-1)} />
      {/if}
      <RadioGroup
        class='noscroll picker-tabs'
        data-start-hidden={hasPrevious || undefined}
        data-end-hidden={hasNext || undefined}
        onmousedown={event => event.preventDefault()}
        orientation='horizontal'
        aria-label='Key category'
        bind:value={() => searching ? '' : group, selectGroup}
      >
        <div class='picker-tab-list'>
          {#each tabs as tab (tab.name)}
            <RadioItem class='desktop-tab' value={tab.name}>
              <span class='desktop-hover tab-face' {@attach !searching && group === tab.name ? revealActiveTab : undefined}>
                <span class='tab-caption' data-caption={tab.name}><span>{tab.name}</span></span>
              </span>
            </RadioItem>
          {/each}
        </div>
      </RadioGroup>
      {#if overflow}
        <IconBtn icon='rmk:chevron-right' title='More categories' size={24} disabled={!hasNext} onclick={() => scrollTabs(1)} />
      {/if}
    </div>

    <div class='picker-search'>
      <Icon icon='rmk:search' width={14} height={14} />
      <input
        type='search'
        placeholder={group === 'Tap & Hold' ? `Search ${editor.slot}` : 'Search keys'}
        aria-label={group === 'Tap & Hold' ? `Search ${editor.slot} actions` : 'Search keys'}
        bind:value={query}
        oninput={resetScroll}
      />
      {#if query}
        <IconBtn icon='lucide:x' title='Clear search' size={22} onclick={() => {
          query = ''
          resetScroll()
        }} />
      {/if}
    </div>
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class='picker-scroll'
    onpointerover={onRowPointerOver}
    onpointermove={onRowPointerMove}
    onpointerdown={onRowPointerDown}
    onclick={onRowClick}
    ondragstart={onRowDragStart}
    {@attach attachScroll}
  >
    {#if catalog.hid.length}
      <div class='picker-column' {@attach searching || group !== 'Basic' ? parkBasicKeys : undefined}>
        <KeyboardBasic onpick={pickHid} current={!panel && binding ? asHidKey(binding) : null} />
        <div class='picker-groups picker-rows' {@attach mountExtraRows} {@attach syncExtraCurrent}></div>
      </div>
    {/if}
    {#if catalog.hid.length === 0}
      <div class='picker-column picker-skeleton' role='status' aria-label='Loading keycodes'>
        <span class='sr-only'>Loading keycodes…</span>
      </div>
    {:else if group === 'Mapped' && !searching}
      <div class='picker-column'>
        {@render rows(mapped)}
      </div>
    {:else if building}
      {#if advancedBuilder.current}
        {@const AdvancedBuilderView = advancedBuilder.current}
        {#key group}
          <AdvancedBuilderView
            kind={group === 'Modifiers' ? 'modifiers' : 'tap-hold'}
            groups={shown}
            query={needle}
            {target}
            activeSlot={editor.slot}
            {binding}
            showCurrent={!panel}
            {onpick}
            {onmanageprofile}
            onslot={(slot) => {
              editor = { target, slot }
              query = ''
              resetScroll()
            }}
          />
        {/key}
      {:else}
        {#await advancedBuilder.load() then AdvancedBuilderView}
          {#key group}
            <AdvancedBuilderView
              kind={group === 'Modifiers' ? 'modifiers' : 'tap-hold'}
              groups={shown}
              query={needle}
              {target}
              activeSlot={editor.slot}
              {binding}
              showCurrent={!panel}
              {onpick}
              {onmanageprofile}
              onslot={(slot) => {
                editor = { target, slot }
                query = ''
                resetScroll()
              }}
            />
          {/key}
        {/await}
      {/if}
    {:else if group === 'One-shot' && !searching}
      <div class='picker-column one-shot-list'>
        {#each ['Left', 'Right'] as side (side)}
          <div class='one-shot-row'>
            <span>{side}</span>
            {#each shown.flatMap(g => g.entries).filter(entry => entry.id.startsWith(`OSM ${side[0]}`)) as entry (entry.id)}
              {@render key(entry, '', entry.id.slice(5).replace('Gui', 'GUI'), 56)}
            {/each}
          </div>
        {/each}
      </div>
    {:else if !searching && (group === 'Macros' || group === 'Morse')}
      <div class='picker-column preset-list'>
        {#each presets as entry (entry.id)}
          {@render key(entry)}
        {/each}
      </div>
    {:else if group === 'Layer' && !searching}
      <div class='picker-column'>
        {#if layerPicker.current}
          {@const LayerPickerView = layerPicker.current}
          <LayerPickerView entries={layers} current={currentBinding} draggable onpick={entry => onpick(entry.action)} />
        {:else}
          {#await layerPicker.load() then LayerPickerView}
            <LayerPickerView entries={layers} current={currentBinding} draggable onpick={entry => onpick(entry.action)} />
          {/await}
        {/if}
      </div>
    {:else if searching || group !== 'Basic'}
      {#if shown.length === 0}
        <p class='picker-column text-xs text-muted-foreground'>
          {searching ? 'No matching keys.' : 'No keys available.'}
        </p>
      {:else}
        <div class={searching ? 'picker-results' : 'picker-column'}>
          {@render rows(searching ? shown : choices, searching, needle)}
        </div>
      {/if}
    {/if}
  </div>
</div>
