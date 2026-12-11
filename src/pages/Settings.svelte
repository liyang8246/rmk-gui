<script lang='ts'>
  import type { KeyboardBackup } from '../lib/backup'
  import Icon from '@iconify/svelte'
  import Button from '../components/ui/Button.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import Select from '../components/ui/Select.svelte'
  import { parseBackup } from '../lib/backup'
  import { ACCENTS, theme } from '../lib/theme.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, deviceStore, keyboardStore } from '../stores'

  let fileInput: HTMLInputElement | undefined
  let custom = $state(false)
  let hex = $state(theme.accent)
  let invalidHex = $state(false)
  let pending = $state.raw<{ fileName: string, backup: KeyboardBackup, notes: string[] } | null>(null)

  function exportConfig() {
    const device = keyboardStore.device
    const config = keyboardStore.config
    if (!device || !config) return
    const payload = {
      device: { info: device.info, capabilities: device.capabilities, layout: device.layout },
      config,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `${device.info.product_name.trim() || 'keyboard'}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${a.download}`)
  }

  async function readBackup(file: File) {
    try {
      const backup = parseBackup(await file.text())
      const preview = keyboardStore.previewImport(backup)
      if (preview.isErr()) {
        toast.error('Cannot restore backup', preview.error)
        return
      }
      pending = { fileName: file.name, backup, notes: preview.value }
    }
    catch (e) {
      toast.error('Could not read the backup', e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'Invalid keyboard backup file.')
    }
  }

  function applyImport() {
    const backup = pending?.backup
    pending = null
    if (!backup) return
    toast.info('Restoring backup…')
    void keyboardStore.importConfig(backup).match(
      notes => notes.length ? toast.info('Backup restored with adjustments', notes.join(' ')) : toast.success('Backup restored'),
      e => toast.error('Restore failed', describeKeyboardError(e)),
    )
  }
  function chooseAccent(value: string) {
    custom = value === 'custom'
    invalidHex = false
    if (custom) hex = theme.accent
    else theme.setAccent(value)
  }

  function applyAccent() {
    invalidHex = !theme.setAccent(hex.trim())
    if (!invalidHex) custom = false
  }
</script>

<ScreenScroll title='Settings'>
  <section class='mb-6'>
    <h2 class='mb-2 text-sm font-medium'>Appearance</h2>
    <FieldRow label='Theme'>
      <Segmented
        items={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        value={theme.value}
        height={25}
        onchange={v => theme.set(v)}
      />
    </FieldRow>
    <FieldRow label='Accent color'>
      <span class='size-2.5 rounded-full' style:background={theme.accent} aria-hidden='true'></span>
      <Select
        label='Accent color'
        items={[...ACCENTS, { value: 'custom', label: 'Custom…' }]}
        value={ACCENTS.some(option => option.value === theme.accent) ? theme.accent : 'custom'}
        onchange={chooseAccent}
      />
    </FieldRow>
    {#if custom || !ACCENTS.some(option => option.value === theme.accent)}
      <form onsubmit={(event) => {
        event.preventDefault()
        applyAccent()
      }}>
        <FieldRow label='Custom color'>
          <input
            class='desktop-number'
            aria-label='Hex color'
            aria-invalid={invalidHex}
            placeholder='#406F9B'
            maxlength={7}
            bind:value={hex}
          />
          <Button onclick={applyAccent}>Apply</Button>
        </FieldRow>
        {#if invalidHex}<p class='text-right text-xs text-destructive'>Enter a hex color with enough contrast on white.</p>{/if}
      </form>
    {/if}
  </section>

  <section class='mb-6'>
    <h2 class='mb-2 text-sm font-medium'>Startup</h2>
    <FieldRow label='Connect on launch'>
      <button
        class='desktop-hover desktop-action'
        type='button'
        role='switch'
        aria-label='Connect on launch'
        aria-checked={deviceStore.autoConnect}
        onclick={() => deviceStore.setAutoConnect(!deviceStore.autoConnect)}
      >
        <span class='desktop-switch' aria-hidden='true'></span>
      </button>
    </FieldRow>
  </section>

  <section>
    <h2 class='mb-2 text-sm font-medium'>Backup</h2>
    <FieldRow label='Keyboard configuration'>
      <input
        class='hidden'
        type='file'
        accept='.json,application/json'
        {@attach (node) => { fileInput = node }}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void readBackup(file)
        }}
      />
      <Button disabled={!keyboardStore.config || keyboardStore.isDemo} onclick={() => fileInput?.click()}>
        <Icon icon='lucide:folder-open' width={15} height={15} />
        Restore
      </Button>
      <Button disabled={!keyboardStore.config} onclick={exportConfig}>
        <Icon icon='lucide:download' width={15} height={15} />
        Export
      </Button>
    </FieldRow>
  </section>
</ScreenScroll>

{#if pending && keyboardStore.device}
  <ConfirmOverlay
    title='Restore this backup?'
    confirmLabel='Overwrite keyboard'
    onconfirm={applyImport}
    onclose={() => (pending = null)}
  >
    <dl class='mb-3 grid gap-1'>
      <dt class='font-semibold text-foreground'>Backup file</dt>
      <dd class='wrap-anywhere'>{pending.fileName}</dd>
      <dt class='mt-1 font-semibold text-foreground'>Connected keyboard</dt>
      <dd>{keyboardStore.connection?.label}</dd>
    </dl>
    The layouts match. Restoring will replace the keymap and apply the backup’s settings to supported slots.
    {#if pending.notes.length}
      <ul class='mt-2 max-h-[30vh] list-disc space-y-1 overflow-y-auto pl-5'>
        {#each pending.notes as note (note)}
          <li>{note}</li>
        {/each}
      </ul>
    {/if}
  </ConfirmOverlay>
{/if}
