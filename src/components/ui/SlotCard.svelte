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

<section class='rule-group' data-draft={fresh || undefined}>
  <header class='section-heading'>
    <h2>{label}{#if fresh}<small>Draft</small>{/if}</h2>
    <div class='flex min-w-0 items-center gap-2'>
      {#if actions}{@render actions()}{/if}
      <IconBtn icon='rmk:trash-2' title={deleteTitle} disabled={deleteDisabled} onclick={ondelete} />
    </div>
  </header>
  {@render children()}
</section>
