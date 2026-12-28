<script module lang='ts'>
  import { lazy } from '../lib/lazy'

  const unlockDialog = lazy(() => import('./UnlockOverlay.svelte').then(m => m.default))
</script>

<script lang='ts'>
  import type { ScreenId } from '../lib/screens.svelte'
  import type { Variant } from '../rynk'
  import { aimControl } from '../lib/key-reflection'
  import { SCREENS, screens } from '../lib/screens.svelte'
  import { macTitlebar } from '../lib/titlebar'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import LayoutProjection from './LayoutProjection.svelte'
  import Icon from './ui/Icon.svelte'
  import IconBtn from './ui/IconBtn.svelte'

  interface Props {
    collapsed: boolean
    variant?: Variant
    ontoggle: () => void
    onswitch: (event: MouseEvent) => void
  }

  const { collapsed, variant, ontoggle, onswitch }: Props = $props()
  const device = $derived(keyboardStore.device)
  const name = $derived((keyboardStore.isDemo ? variant?.name : device?.info.product_name.trim()) || 'Keyboard')
  const lock = $derived(keyboardStore.status?.lockStatus)
  const lockable = $derived((lock?.key_positions.length ?? 0) > 0)
  const groups = [
    { name: 'Keymap and actions', screens: ['keymap', 'combos', 'macros', 'morse', 'forks'] },
    { name: 'Keyboard tools', screens: ['tester', 'device'] },
  ] as const satisfies readonly { name: string, screens: readonly ScreenId[] }[]

  let unlocking = $state(false)

  function relock() {
    void keyboardStore.lock().mapErr(e => toast.error(describeKeyboardError(e)))
  }
</script>

{#snippet link(id: ScreenId)}
  {@const entry = SCREENS.find(screen => screen.id === id)!}
  {@const current = screens.current === entry.id}
  <button
    type='button'
    class='desktop-hover desktop-nav-row'
    aria-current={current ? 'page' : undefined}
    data-page={entry.id}
    aria-label={entry.label}
    title={collapsed ? entry.label : undefined}
    onpointerenter={current ? aimControl : undefined}
    onpointermove={current ? aimControl : undefined}
    onpointerdown={current ? aimControl : undefined}
    onclick={() => screens.go(entry.id)}
  >
    <Icon icon={entry.icon} width={16} height={16} />
    <span class='desktop-nav-label'>{entry.label}</span>
  </button>
{/snippet}

<aside class='desktop-sidebar' aria-label='Workspace'>
  <div class='desktop-sidebar-tools' data-tauri-drag-region={macTitlebar}>
    <IconBtn icon='rmk:panel-left' size={29} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onclick={ontoggle} />
  </div>

  <nav class='desktop-navigation noscroll' aria-label='Workspace pages'>
    {#each groups as group (group.name)}
      <div class='desktop-nav-group' role='group' aria-label={group.name}>
        {#each group.screens as id (id)}
          {@render link(id)}
        {/each}
      </div>
    {/each}
  </nav>

  <div class='desktop-sidebar-footer'>
    {#if lock?.locked}
      <button
        type='button'
        class='desktop-hover desktop-nav-row'
        aria-label='Unlock keyboard'
        disabled={!lockable}
        onclick={() => (unlocking = true)}
      >
        <Icon icon='lucide:lock' width={16} height={16} />
        <span class='desktop-nav-label'>Locked</span>
      </button>
    {:else if lockable}
      <button type='button' class='desktop-hover desktop-nav-row' aria-label='Lock keyboard' onclick={relock}>
        <Icon icon='lucide:lock-open' width={16} height={16} />
        <span class='desktop-nav-label'>Lock keyboard</span>
      </button>
    {/if}
    {@render link('settings')}
    <button
      class='desktop-hover desktop-device-row desktop-nav-row'
      type='button'
      aria-label='Switch keyboard, {name}'
      title={collapsed ? name : undefined}
      onclick={onswitch}
    >
      <span class='desktop-device-icon'>
        {#if variant}
          <LayoutProjection {variant} class='size-3.5' />
        {:else}
          <Icon icon='lucide:keyboard' width={14} height={14} />
        {/if}
      </span>
      <span class='desktop-nav-label'>
        <span class='truncate'>{name}</span>
        <Icon icon='rmk:chevrons-up-down' width={12} height={12} />
      </span>
    </button>
  </div>
</aside>

{#if unlocking}
  {#if unlockDialog.current}
    {@const UnlockDialog = unlockDialog.current}
    <UnlockDialog onclose={() => (unlocking = false)} />
  {:else}
    {#await unlockDialog.load() then UnlockDialog}
      <UnlockDialog onclose={() => (unlocking = false)} />
    {/await}
  {/if}
{/if}
