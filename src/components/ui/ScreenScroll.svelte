<script lang='ts'>
  import type { Snippet } from 'svelte'

  interface Props {
    title: string
    desc?: string
    actions?: Snippet
    children: Snippet
  }

  const { title, desc, actions, children }: Props = $props()
</script>

<div class='min-w-0 flex-1 overflow-y-auto'>
  <div class='
    mx-auto w-[calc(100%-24px)] max-w-[796px] pt-8 pb-10
    sm:w-[calc(100%-48px)]
  '>
    <div class='mb-5 flex min-h-[30px] flex-wrap items-center gap-x-4 gap-y-2'>
      <div>
        <h1 class='text-xl font-semibold tracking-tight text-foreground'>
          {title}
        </h1>
        {#if desc}
          <p class='mt-1 text-[13.5px] text-muted-foreground'>{desc}</p>
        {/if}
      </div>
      {#if actions}
        <div class='ml-auto flex gap-2'>{@render actions()}</div>
      {/if}
    </div>
    {@render children()}
  </div>
</div>
