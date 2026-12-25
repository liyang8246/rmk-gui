<script lang='ts'>
  import type { Snippet } from 'svelte'

  interface Props {
    label: string
    for?: string
    children: Snippet
  }

  const { label, for: htmlFor, children }: Props = $props()
</script>

<div class='settings-row'>
  {#if htmlFor}
    <label for={htmlFor}>{label}</label>
  {:else}
    <span>{label}</span>
  {/if}
  <div class='settings-value'>
    {@render children()}
  </div>
</div>
