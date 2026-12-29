<script module lang='ts'>
  import type ToasterListComponent from './ToasterList.svelte'

  let loaded = $state.raw<typeof ToasterListComponent | undefined>(undefined)
  let pending: Promise<typeof ToasterListComponent> | undefined

  export function preloadToaster() {
    pending ??= import('./ToasterList.svelte').then((m) => {
      loaded = m.default
      return m.default
    })
    return pending
  }
</script>

<script lang='ts'>
  import { toast } from './toast.svelte'
</script>

<div
  class='
    pointer-events-none fixed inset-x-4 top-0 bottom-4 z-100 flex flex-col
    items-center justify-end gap-2
  '
  aria-live='polite'
>
  {#if loaded}
    {@const ToasterList = loaded}
    <ToasterList />
  {:else if toast.items.length > 0}
    {#await preloadToaster() then ToasterList}
      <ToasterList />
    {/await}
  {/if}
</div>
