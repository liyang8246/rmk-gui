<script module lang='ts'>
  import type { Component } from 'svelte'
  import type { ScreenId } from '../lib/screens.svelte'
  import type MorseProfilesComponent from './MorseProfiles.svelte'
  import type OverlayComponent from './ui/Overlay.svelte'
  import { lazy } from '../lib/lazy'

  type LazyScreen = Exclude<ScreenId, 'keymap' | 'tester'>
  const pages: Record<LazyScreen, ReturnType<typeof lazy<Component>>> = {
    macros: lazy(() => import('../pages/Macros.svelte').then(m => m.default)),
    combos: lazy(() => import('../pages/Combos.svelte').then(m => m.default)),
    morse: lazy(() => import('../pages/Morses.svelte').then(m => m.default)),
    sticky: lazy(() => import('../pages/Sticky.svelte').then(m => m.default)),
    mouse: lazy(() => import('../pages/AutoMouse.svelte').then(m => m.default)),
    forks: lazy(() => import('../pages/Forks.svelte').then(m => m.default)),
    device: lazy(() => import('../pages/Device.svelte').then(m => m.default)),
    settings: lazy(() => import('../pages/Settings.svelte').then(m => m.default)),
  }

  interface ProfileModalParts {
    Overlay: typeof OverlayComponent
    MorseProfiles: typeof MorseProfilesComponent
  }
  const profileModal = lazy<ProfileModalParts>(() =>
    Promise.all([import('./ui/Overlay.svelte'), import('./MorseProfiles.svelte')]).then(([o, m]) => ({
      Overlay: o.default,
      MorseProfiles: m.default,
    })),
  )
</script>

<script lang='ts'>
  import { onDestroy, tick } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import { DEFAULT_STICKY_PROFILE } from '../lib/action-eq'
  import { catalog } from '../lib/catalog.svelte'
  import { restoreDialogFocus } from '../lib/dialog-focus'
  import { History } from '../lib/history.svelte'
  import { renderVariants } from '../lib/layout'
  import { preference, savePreference } from '../lib/preferences'
  import { initDrafts } from '../lib/rule-draft.svelte'
  import { screens } from '../lib/screens.svelte'
  import { preloadToaster } from '../lib/Toaster.svelte'
  import Connect from '../pages/Connect.svelte'
  import Keymap from '../pages/Keymap.svelte'
  import Tester from '../pages/Tester.svelte'
  import { deviceStore, keyboardStore } from '../stores'
  import Sidebar from './Sidebar.svelte'
  import '../assets/css/workspace.css'
  import '../lib/extra-icons'

  const history = new History()
  initDrafts()
  let layer = $state(0)
  const narrowScreen = new MediaQuery('(max-width: 639px)')
  const webkit = CSS.supports('font', '-apple-system-body')
  let desktopCollapsed = $state(preference('rmk-sidebar-collapsed') === 'true')
  let narrowCollapsed = $state(true)
  let sidebarMoving = $state(false)
  const collapsed = $derived(narrowScreen.current ? narrowCollapsed : desktopCollapsed)
  let deviceButton = $state<HTMLButtonElement>()
  let pickedVariant = $state<number | null>(null)

  const device = $derived(keyboardStore.device)
  const variants = $derived(renderVariants(device?.layout, device?.capabilities))
  const variantIndex = $derived(pickedVariant ?? device?.layout.default_variant ?? 0)
  const variant = $derived(variants[variantIndex] ?? variants[0])

  if (keyboardStore.isDemo) catalog.loadDemo()
  else void catalog.load()
  preloadToaster()

  const sessionDevice = keyboardStore.device
  onDestroy(() => {
    // A conflict refresh replaces the workspace without ending the device session.
    if (keyboardStore.device !== sessionDevice) {
      screens.macroSlot = null
      screens.macroText = {}
    }
    screens.profileTrigger = undefined
    screens.profileView = 'default'
    screens.stickyProfile = DEFAULT_STICKY_PROFILE
  })

  function toggleSidebar() {
    if (narrowScreen.current) {
      narrowCollapsed = !narrowCollapsed
      return
    }
    desktopCollapsed = !desktopCollapsed
    savePreference('rmk-sidebar-collapsed', String(desktopCollapsed))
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

{#snippet profileDialog(parts: ProfileModalParts)}
  {@const ProfileOverlay = parts.Overlay}
  {@const ProfileContent = parts.MorseProfiles}
  <ProfileOverlay slim class='profile-dialog' title='Morse profiles' origin={screens.profileTrigger} onclose={() => (screens.profileTrigger = undefined)}>
    <ProfileContent />
  </ProfileOverlay>
{/snippet}

<!-- WebKit repaints every keyboard shadow when an ancestor becomes inert. -->
<div
  inert={keyboardStore.syncing || (!!deviceButton && !webkit)}
  aria-busy={keyboardStore.syncing}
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
        {history}
        {layer}
        {variants}
        {variantIndex}
        onlayer={next => (layer = next)}
        onvariant={index => (pickedVariant = index)}
      />
    {:else if screens.current === 'tester'}
      <Tester {variant} />
    {:else}
      {@const pageLoader = pages[screens.current]}
      {#await pageLoader() then ActivePage}
        <ActivePage />
      {:catch}
        <p class='m-auto' role='alert'>Could not load this page. <button type='button' class='
          underline
        ' onclick={() => location.reload()}>Reload</button></p>
      {/await}
    {/if}
  </main>
</div>

{#if deviceButton}
  <Connect {variant} trigger={deviceButton} onback={returnToWorkspace} />
{/if}

{#if screens.profileTrigger}
  {#await profileModal() then parts}
    {@render profileDialog(parts)}
  {/await}
{/if}
