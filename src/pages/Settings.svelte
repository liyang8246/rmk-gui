<script lang='ts'>
  import type { KeyboardBackup } from '../lib/backup'
  import Icon from '@iconify/svelte'
  import { isTauri } from '@tauri-apps/api/core'
  import logo from '../assets/img/logo.svg'
  import Button from '../components/ui/Button.svelte'
  import Card from '../components/ui/Card.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import Pill from '../components/ui/Pill.svelte'
  import Row from '../components/ui/Row.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Segmented from '../components/ui/Segmented.svelte'
  import Unsupported from '../components/ui/Unsupported.svelte'
  import { parseBackup } from '../lib/backup'
  import { theme } from '../lib/theme.svelte'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'

  let fileInput: HTMLInputElement | undefined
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
</script>

<ScreenScroll title='Settings'>
  <Card class='mb-4' flush>
    <Row class='border-b border-border'>
      <div class='text-[13.5px] font-semibold text-foreground'>Appearance</div>
      <div class='ml-auto'>
        <Segmented
          items={[
            { value: 'light', label: 'Light', icon: 'lucide:sun' },
            { value: 'dark', label: 'Dark', icon: 'lucide:moon' },
          ]}
          value={theme.value}
          height={32}
          onchange={v => theme.set(v)}
        />
      </div>
    </Row>

    <Row class='border-b border-border'>
      <div class='text-[13.5px] font-semibold text-foreground'>Language</div>
      <span class='ml-auto text-xs text-muted-foreground'>English (US)</span>
    </Row>

    <Row class='border-b border-border'>
      <div>
        <div class='text-[13.5px] font-semibold text-foreground'>
          Start on last device
        </div>
        <div class='text-xs text-muted-foreground'>
          Reconnect on launch when exactly one keyboard is attached.
        </div>
      </div>
      <span class='ml-auto'>
        {#if isTauri()}
          <Pill tone='ok'>On</Pill>
        {:else}
          <Pill tone='muted'>Unavailable in the browser</Pill>
        {/if}
      </span>
    </Row>

    <Row>
      <div>
        <div class='text-[13.5px] font-semibold text-foreground'>Backup keymap</div>
        <div class='text-xs text-muted-foreground'>
          Save the keyboard's configuration to a file, or restore one.
        </div>
      </div>
      <div class='ml-auto flex gap-2'>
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
        <Button
          title={keyboardStore.isDemo ? 'Connect a keyboard to restore a configuration backup' : undefined}
          disabled={!keyboardStore.config || keyboardStore.isDemo}
          onclick={() => fileInput?.click()}
        >
          <Icon icon='lucide:folder-open' width={15} height={15} />
          Import
        </Button>
        <Button
          disabled={!keyboardStore.config}
          onclick={exportConfig}
        >
          <Icon icon='lucide:save' width={15} height={15} />
          Export
        </Button>
      </div>
    </Row>
  </Card>

  <Card class='mb-4'>
    <Unsupported>
      Export writes the protocol's own JSON, not a keyboard.toml.
    </Unsupported>
  </Card>

  <Card class='flex items-center gap-3.5'>
    <img class='h-7 w-auto shrink-0' src={logo} alt='RMK' />
    <div>
      <div class='text-[13.5px] font-semibold text-foreground'>
        Rynk — a friendlier RMK configurator
      </div>
      <div class='text-xs text-muted-foreground'>
        Built on RMK · Rust keyboard firmware · rmk.rs
      </div>
    </div>
  </Card>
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
