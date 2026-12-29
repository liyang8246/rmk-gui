<script lang='ts'>
  import type { Snippet } from 'svelte'

  const { children }: { children: Snippet } = $props()
</script>

<div class='min-w-0 py-2'>
  <p class='py-3 text-center text-[13px] text-muted-foreground'>
    {@render children()}
  </p>
</div>
