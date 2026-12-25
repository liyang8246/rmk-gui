<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { macTitlebar } from '../../lib/titlebar'

  interface Props {
    title: string
    desc?: string
    count?: string
    narrow?: boolean
    heading?: Snippet
    actions?: Snippet
    children: Snippet
  }

  const { title, desc, count, narrow = false, heading, actions, children }: Props = $props()
</script>

<div class='page-scroll' data-tauri-drag-region={macTitlebar}>
  <div class={['page-column', narrow && 'page-column-narrow']} data-page={title}>
    <div class='page-title' data-tauri-drag-region={macTitlebar}>
      <div>
        {#if heading}
          <h1 class='sr-only'>{title}</h1>
          {@render heading()}
        {:else}
          <h1>{title}</h1>
        {/if}
        {#if desc}<p class='mt-1 text-xs text-muted-foreground'>{desc}</p>{/if}
      </div>
      {#if actions || count}
        <div class='page-actions'>
          {#if count}<span class='page-count'>{count}</span>{/if}
          {@render actions?.()}
        </div>
      {/if}
    </div>
    {@render children()}
  </div>
</div>
