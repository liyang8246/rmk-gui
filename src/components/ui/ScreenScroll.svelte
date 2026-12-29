<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { macTitlebar } from '../../lib/titlebar'
  import '../../assets/css/secondary.css'

  interface Props {
    title: string
    count?: string
    narrow?: boolean
    heading?: Snippet
    actions?: Snippet
    children: Snippet
  }

  const { title, count, narrow = false, heading, actions, children }: Props = $props()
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
