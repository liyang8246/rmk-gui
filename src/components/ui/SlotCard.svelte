<script lang='ts'>
  import type { Snippet } from 'svelte'
  import IconBtn from './IconBtn.svelte'

  interface Props {
    label: string
    fresh?: boolean
    deleteTitle: string
    deleteDisabled?: boolean
    ondelete: () => void
    actions?: Snippet
    children: Snippet
  }

  const { label, fresh = false, deleteTitle, deleteDisabled = false, ondelete, actions, children }: Props = $props()
</script>

<section class='rule-group' {@attach (node) => { if (fresh) node.scrollIntoView({ block: 'nearest' }) }}>
  <header class='section-heading'>
    <h2>{label}</h2>
    <div class='flex min-w-0 items-center gap-2'>
      {#if fresh}<span class='text-xs text-muted-foreground'>Draft</span>{/if}
      {#if actions}{@render actions()}{/if}
      <IconBtn icon='rmk:trash-2' title={deleteTitle} disabled={deleteDisabled} onclick={ondelete} />
    </div>
  </header>
  {@render children()}
</section>
