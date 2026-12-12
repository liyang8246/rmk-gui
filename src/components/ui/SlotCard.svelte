<script lang='ts'>
  import type { Snippet } from 'svelte'
  import Card from './Card.svelte'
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

<div {@attach (node) => { if (fresh) node.scrollIntoView({ block: 'nearest' }) }}>
  <Card class={fresh
    ? 'flex flex-col gap-1.5 rounded-md ring-1 ring-brand/30'
    : 'flex flex-col gap-1.5'}>
    <div class='flex flex-wrap items-center gap-2.5'>
      <span class='text-sm font-medium text-foreground'>{label}</span>
      <div class='ml-auto flex items-center gap-1'>
        {#if actions}{@render actions()}{/if}
        <IconBtn icon='lucide:trash-2' title={deleteTitle} disabled={deleteDisabled} onclick={ondelete} />
      </div>
    </div>

    {@render children()}
  </Card>
</div>
