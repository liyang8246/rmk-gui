<script lang='ts'>
  import type { Snippet } from 'svelte'
  import Button from './Button.svelte'
  import Overlay from './Overlay.svelte'

  interface Props {
    title: string
    confirmLabel: string
    destructive?: boolean
    disabled?: boolean
    onconfirm: () => void
    onclose: () => void
    children: Snippet
  }

  const { title, confirmLabel, destructive, disabled, onconfirm, onclose, children: content }: Props = $props()
  let confirmed = false

  function finishClose() {
    const close = onclose
    if (confirmed) onconfirm()
    close()
  }
</script>

<Overlay {title} onclose={finishClose} slim>
  {#snippet children(close)}
    <div class='flex flex-1 flex-col gap-4'>
      <div class='confirm-copy'>
        {@render content()}
      </div>
      <div class='confirm-actions' data-destructive={destructive || undefined}>
        <Button onclick={close}>Cancel</Button>
        <Button
          variant='brand'
          {disabled}
          onclick={() => {
            confirmed = true
            close()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  {/snippet}
</Overlay>
