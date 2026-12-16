<script lang='ts'>
  import type { ScreenId } from '../lib/screens.svelte'
  import type { Variant } from '../rynk'
  import Icon from '@iconify/svelte'
  import { aimControl } from '../lib/key-reflection'
  import { SCREENS, screens } from '../lib/screens.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import LayoutProjection from './LayoutProjection.svelte'
  import IconBtn from './ui/IconBtn.svelte'
  import UnlockOverlay from './UnlockOverlay.svelte'

  interface Props {
    collapsed: boolean
    variant?: Variant
    ontoggle: () => void
    onswitch: () => void
  }

  const { collapsed, variant, ontoggle, onswitch }: Props = $props()
  const device = $derived(keyboardStore.device)
  const name = $derived((keyboardStore.isDemo ? variant?.name : device?.info.product_name.trim()) || 'Keyboard')
  const lock = $derived(keyboardStore.status?.lockStatus)
  const lockable = $derived((lock?.key_positions.length ?? 0) > 0)
  const groups = [
    { name: 'Keymap and actions', screens: ['keymap', 'combos', 'macros', 'morse', 'forks'] },
    { name: 'Keyboard tools', screens: ['behavior', 'tester', 'device'] },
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
    onpointerenter={current ? aimControl : undefined}
    onpointermove={current ? aimControl : undefined}
    onpointerdown={current ? aimControl : undefined}
    onclick={() => screens.go(entry.id)}
  >
    <Icon icon={entry.icon} width={16} height={16} />
    {#if !collapsed}<span>{entry.label}</span>{/if}
  </button>
{/snippet}

<aside class='desktop-sidebar' aria-label='Workspace'>
  <div class='desktop-sidebar-tools'>
    <div class='window-lights' aria-hidden='true'><i></i><i></i><i></i></div>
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
        {#if !collapsed}<span>Locked</span>{/if}
      </button>
    {:else if lockable}
      <button type='button' class='desktop-hover desktop-nav-row' aria-label='Lock keyboard' onclick={relock}>
        <Icon icon='lucide:lock-open' width={16} height={16} />
        {#if !collapsed}<span>Lock keyboard</span>{/if}
      </button>
    {/if}
    {@render link('settings')}
    <button
      class='desktop-hover desktop-device-row desktop-nav-row'
      type='button'
      aria-label='Switch keyboard, {name}'
      onclick={onswitch}
    >
      <span class='desktop-device-icon'>
        {#if variant}
          <LayoutProjection {variant} class='size-3.5' />
        {:else}
          <Icon icon='lucide:keyboard' width={14} height={14} />
        {/if}
      </span>
      {#if !collapsed}
        <span>{name}</span>
        <Icon icon='rmk:chevrons-up-down' width={12} height={12} />
      {/if}
    </button>
  </div>
</aside>

{#if unlocking}
  <UnlockOverlay onclose={() => (unlocking = false)} />
{/if}
