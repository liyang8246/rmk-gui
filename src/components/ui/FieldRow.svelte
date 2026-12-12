<script lang='ts'>
  import type { Snippet } from 'svelte'

  interface Props {
    label: string
    /// Muted explanation after the control.
    hint?: string
    children: Snippet
  }

  const { label, hint, children }: Props = $props()
</script>

<div class='settings-row'>
  <span>{label}</span>
  <div class='settings-value'>
    {@render children()}
    {#if hint}<span class='text-xs text-muted-foreground'>{hint}</span>{/if}
  </div>
</div>
