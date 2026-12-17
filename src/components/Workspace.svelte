<script lang='ts'>
  import type { ConnectionMethod } from '../pages/Connect.svelte'
  import { onDestroy, tick } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import { catalog } from '../lib/catalog.svelte'
  import { restoreDialogFocus } from '../lib/dialog-focus'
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
  import MorseProfiles from './MorseProfiles.svelte'
  import Sidebar from './Sidebar.svelte'
  import Overlay from './ui/Overlay.svelte'

  let { method = $bindable() }: { method: ConnectionMethod } = $props()
  let layer = $state(0)
  const narrowScreen = new MediaQuery('(max-width: 639px)')
  const webkit = CSS.supports('font', '-apple-system-body')
  let desktopCollapsed = $state(localStorage.getItem('rmk-sidebar-collapsed') === 'true')
  let narrowCollapsed = $state(true)
  let sidebarMoving = $state(false)
  const collapsed = $derived(narrowScreen.current ? narrowCollapsed : desktopCollapsed)
  let deviceButton = $state<HTMLButtonElement>()
  let pickedVariant = $state<number | null>(null)

  const device = $derived(keyboardStore.device)
  const variants = $derived(renderVariants(device?.layout, device?.capabilities))
  const variantIndex = $derived(pickedVariant ?? device?.layout.default_variant ?? 0)
  const variant = $derived(variants[variantIndex] ?? variants[0])

  void catalog.load()

  onDestroy(() => {
    screens.profileTrigger = undefined
    screens.profileView = 'default'
  })

  function toggleSidebar() {
    if (narrowScreen.current) {
      narrowCollapsed = !narrowCollapsed
      return
    }
    desktopCollapsed = !desktopCollapsed
    localStorage.setItem('rmk-sidebar-collapsed', String(desktopCollapsed))
  }

  function trackSidebar(event: TransitionEvent) {
    if (event.target === event.currentTarget && event.propertyName === 'grid-template-columns')
      sidebarMoving = event.type === 'transitionrun'
  }

  function switchKeyboard(event: MouseEvent) {
    deviceButton = event.currentTarget as HTMLButtonElement
    if (webkit && document.activeElement instanceof HTMLElement) document.activeElement.blur()
    void deviceStore.scan()
  }

  async function returnToWorkspace() {
    const trigger = deviceButton
    deviceButton = undefined
    await tick()
    restoreDialogFocus(trigger)
  }
</script>

<!-- WebKit repaints every keyboard shadow when an ancestor becomes inert. -->
<div
  inert={!!deviceButton && !webkit}
  aria-hidden={deviceButton && webkit ? 'true' : undefined}
  data-sidebar-moving={sidebarMoving || undefined}
  ontransitionrun={trackSidebar}
  ontransitionend={trackSidebar}
  ontransitioncancel={trackSidebar}
  onfocusincapture={(event) => {
    if (deviceButton && event.target instanceof HTMLElement) event.target.blur()
  }}
  class={['desktop-shell', collapsed && 'desktop-shell-compact']}
>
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
</div>

{#if deviceButton}
  <Connect bind:method {variant} trigger={deviceButton} onback={returnToWorkspace} />
{/if}

{#if screens.profileTrigger}
  <Overlay slim class='profile-dialog' title='Morse Profiles' origin={screens.profileTrigger} onclose={() => (screens.profileTrigger = undefined)}>
    <MorseProfiles />
  </Overlay>
{/if}
