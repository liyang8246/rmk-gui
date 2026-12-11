<script lang='ts'>
  import type { Snippet } from 'svelte'
  import { Dialog } from 'bits-ui'
  import IconBtn from './IconBtn.svelte'

  interface Props {
    title: string
    subtitle?: string
    /// Compact dialog for confirmations; the default fits the keycode picker.
    slim?: boolean
    onclose: () => void
    children: Snippet
  }

  const { title, subtitle, slim = false, onclose, children }: Props = $props()
</script>

<!-- The parent mounts this only while open, so the dialog is always open and
     every way out — Escape, the backdrop, the close button — funnels through
     `onclose`. Focus trapping and scroll lock come with Dialog. -->
<Dialog.Root open onOpenChange={(open) => { if (!open) onclose() }}>
  <Dialog.Portal>
    <Dialog.Overlay
      class={`
        fixed inset-0 z-90 animate-fade bg-[rgb(33_47_59/0.19)]
        backdrop-blur-[2px]
      `}
    />
    <Dialog.Content
      class={[
        `
          fixed top-1/2 left-1/2 z-90 flex -translate-1/2 flex-col
          overflow-hidden desktop-pane
        `,
        slim
          ? 'max-h-[86%] w-[min(440px,92%)]'
          : 'h-[min(410px,86%)] w-[min(1084px,calc(100%-48px))]',
      ]}
    >
      <div class='flex min-h-[53px] items-center gap-3 px-4 py-2'>
        <div>
          <Dialog.Title class='
            text-base font-semibold tracking-tight text-foreground
          '>
            {title}
          </Dialog.Title>
          {#if subtitle}
            <Dialog.Description class='mt-0.5 text-xs text-muted-foreground'>
              {subtitle}
            </Dialog.Description>
          {/if}
        </div>
        <IconBtn
          class='ml-auto'
          icon='lucide:x'
          title='Close'
          size={34}
          onclick={onclose}
        />
      </div>
      <div class='flex min-h-0 flex-1 px-3 pb-3'>
        {@render children()}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
