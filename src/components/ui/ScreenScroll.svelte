<script lang='ts'>
  import type { Snippet } from 'svelte'

  interface Props {
    title: string
    desc?: string
    count?: string
    actions?: Snippet
    children: Snippet
  }

  const { title, desc, count, actions, children }: Props = $props()
</script>

<div class='page-scroll'>
  <div class='page-column' data-page={title}>
    <div class='page-title'>
      <div>
        <h1>{title}{#if count}<span class='rule-count'>{count}</span>{/if}</h1>
        {#if desc}<p class='mt-1 text-xs text-muted-foreground'>{desc}</p>{/if}
      </div>
      {#if actions}
        <div class='page-actions'>{@render actions()}</div>
      {/if}
    </div>
    {@render children()}
  </div>
</div>
