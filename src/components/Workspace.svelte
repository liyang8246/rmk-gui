<script lang='ts'>
  import { MediaQuery } from 'svelte/reactivity'
  import { renderVariants } from '../lib/layout'
  import { screens } from '../lib/screens.svelte'
  import Behavior from '../pages/Behavior.svelte'
  import Combos from '../pages/Combos.svelte'
  import Connect from '../pages/Connect.svelte'
  import Device from '../pages/Device.svelte'
  import Forks from '../pages/Forks.svelte'
  import Keymap from '../pages/Keymap.svelte'
  import Macros from '../pages/Macros.svelte'
  import Morses from '../pages/Morses.svelte'
  import Settings from '../pages/Settings.svelte'
  import Tester from '../pages/Tester.svelte'
  import { deviceStore, keyboardStore } from '../stores'
  import Sidebar from './Sidebar.svelte'
  import WorkspaceEdges from './WorkspaceEdges.svelte'

  let layer = $state(0)
  const narrowScreen = new MediaQuery('(max-width: 639px)')
  let desktopCollapsed = $state(localStorage.getItem('rmk-sidebar-collapsed') === 'true')
  let narrowCollapsed = $state(true)
  const collapsed = $derived(narrowScreen.current ? narrowCollapsed : desktopCollapsed)
  let showingDevices = $state(false)
  let pickedVariant = $state<number | null>(null)

  const device = $derived(keyboardStore.device)
  const variants = $derived(renderVariants(device?.layout, device?.capabilities))
  const variantIndex = $derived(pickedVariant ?? device?.layout.default_variant ?? 0)
  const variant = $derived(variants[variantIndex] ?? variants[0])

  function toggleSidebar() {
    if (narrowScreen.current) {
      narrowCollapsed = !narrowCollapsed
      return
    }
    desktopCollapsed = !desktopCollapsed
    localStorage.setItem('rmk-sidebar-collapsed', String(desktopCollapsed))
  }

  function switchKeyboard() {
    showingDevices = true
    void deviceStore.scan()
  }
</script>

{#if showingDevices}
  <Connect {variant} onback={() => (showingDevices = false)} />
{:else}
  <div class={['desktop-shell', collapsed && 'desktop-shell-compact']}>
    <Sidebar {collapsed} {variant} ontoggle={toggleSidebar} onswitch={switchKeyboard} />

    <main class={['desktop-content', screens.current !== 'keymap' && `
      desktop-pane
    `]}>
      {#if screens.current === 'keymap'}
        <Keymap
          {layer}
          {variants}
          {variantIndex}
          onlayer={next => (layer = next)}
          onvariant={index => (pickedVariant = index)}
        />
      {:else if screens.current === 'macros'}
        <Macros />
      {:else if screens.current === 'combos'}
        <Combos />
      {:else if screens.current === 'morse'}
        <Morses />
      {:else if screens.current === 'forks'}
        <Forks />
      {:else if screens.current === 'tester'}
        <Tester />
      {:else if screens.current === 'device'}
        <Device />
      {:else if screens.current === 'behavior'}
        <Behavior />
      {:else if screens.current === 'settings'}
        <Settings />
      {/if}
    </main>
    {#key screens.current === 'keymap'}
      <WorkspaceEdges split={screens.current === 'keymap'} />
    {/key}
  </div>
{/if}
