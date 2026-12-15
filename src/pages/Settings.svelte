<script lang='ts'>
  import type { KeyboardBackup } from '../lib/backup'
  import Icon from '@iconify/svelte'
  import logo from '../assets/img/logo.svg'
  import Button from '../components/ui/Button.svelte'
  import ConfirmOverlay from '../components/ui/ConfirmOverlay.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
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
    <FieldRow label='Color scheme'>
      <Select
        plain
        label='Color scheme'
        items={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        value={theme.value}
        onchange={v => theme.set(v === 'dark' ? 'dark' : 'light')}
      />
    </FieldRow>
    <FieldRow label='Accent color'>
      <Select
        label='Accent color'
        swatch={theme.accent}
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
        <FieldRow label='Hex color'>
          <input
            class='desktop-number accent-well'
            type='color'
            aria-label='Choose a custom color'
            value={/^#[\da-f]{6}$/i.test(hex) ? hex : theme.accent}
            oninput={(event) => {
              hex = event.currentTarget.value
              invalidHex = false
            }}
          />
          <input
            class='desktop-number accent-hex'
            aria-label='Hex color'
            autocomplete='off'
            spellcheck={false}
            aria-invalid={invalidHex}
            aria-describedby={invalidHex ? 'color-error' : undefined}
            oninput={() => (invalidHex = false)}
            placeholder='#406F9B'
            maxlength={7}
            bind:value={hex}
          />
          <Button onclick={applyAccent}>Apply</Button>
        </FieldRow>
        {#if invalidHex}
          <p id='color-error' role='status' class='
            text-right text-xs text-destructive
          '>
            Enter a six-digit hex color with enough contrast on white.
          </p>
        {/if}
      </form>
    {/if}
  </section>

  <section class='mb-6'>
    <h2 class='mb-2 text-sm font-medium'>Startup</h2>
    <FieldRow label='Language'><span class='readout'>English (US)</span></FieldRow>
    <FieldRow label='Start on last device'>
      <button
        class='desktop-hover startup-status'
        type='button'
        role='switch'
        aria-label='Connect on launch'
        aria-checked={deviceStore.autoConnect}
        onclick={() => deviceStore.setAutoConnect(!deviceStore.autoConnect)}
      >
        {#if deviceStore.autoConnect}<Icon icon='rmk:check' width={13} />On{:else}Off{/if}
      </button>
    </FieldRow>
  </section>

  <section>
    <h2 class='mb-2 text-sm font-medium'>Backup</h2>
    <FieldRow label='Keymap and keyboard configuration'>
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
        Import
      </Button>
      <Button disabled={!keyboardStore.config} onclick={exportConfig}>
        Export
      </Button>
    </FieldRow>
  </section>
  <section>
    <h2>About</h2>
    <div class='about-app'>
      <img src={logo} alt='' width={54} height={27} />
      <div><b>RMK GUI</b><p>Rynk protocol · RMK keyboard firmware</p></div>
    </div>
  </section>
</ScreenScroll>

{#if pending && keyboardStore.device}
  <ConfirmOverlay
    title='Restore backup?'
    confirmLabel='Restore backup'
    onconfirm={applyImport}
    onclose={() => (pending = null)}
  >
    <div class='backup-file'><Icon icon='lucide:folder-open' width={17} /><b>{pending.fileName}</b></div>
    Replace the keyboard’s keymap, combos, macros, morse keys and timing with this backup.
    {#if pending.notes.length}
      <ul class='mt-2 max-h-[30vh] list-disc space-y-1 overflow-y-auto pl-5'>
        {#each pending.notes as note (note)}
          <li>{note}</li>
        {/each}
      </ul>
    {/if}
  </ConfirmOverlay>
{/if}
