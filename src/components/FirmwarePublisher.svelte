<script lang='ts'>
  import type { Publisher } from '../lib/ota/package'
  import { invoke, isTauri } from '@tauri-apps/api/core'
  import { remember } from '../lib/ota/cache'
  import { createBackup, openBackup } from '../lib/ota/keys'
  import { hex, initialImages, parsePackage, signPackage } from '../lib/ota/package'
  import { toast } from '../lib/toast.svelte'
  import Button from './ui/Button.svelte'
  import Segmented from './ui/Segmented.svelte'

  const tabs = [
    { value: 'publish', label: 'Sign release' },
    { value: 'factory', label: 'First install' },
  ] as const
  let expanded = $state(false)
  let tab = $state<'publish' | 'factory'>('publish')
  let issuer = $state.raw<Publisher>()
  let create = $state(false)
  let passphrase = $state('')
  let confirm = $state('')
  let keyFile = $state.raw<File>()
  let firmware = $state.raw<File[]>([])
  let name = $state('')
  let trusted = $state.raw<File>()
  let release = $state.raw<File>()
  let ready = $state.raw<{ name: string, files: ReturnType<typeof initialImages> }>()
  let busy = $state(false)
  let message = $state('')
  const migrate = $derived(keyFile?.name.endsWith('.seed') && !create)
  const newBackup = $derived(create || migrate)

  async function save(filename: string, bytes: Uint8Array) {
    if (isTauri()) {
      const file = await invoke<string>('save_firmware', bytes, { headers: { 'x-rmk-filename': filename } })
      toast.success(`Saved ${file} in Downloads`)
    }
    else {
      const link = document.createElement('a')
      link.download = filename
      link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }))
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  }

  async function perform(work: () => Promise<void>) {
    if (busy) return
    busy = true
    message = ''
    try {
      await work()
    }
    catch (e) {
      message = e instanceof Error ? e.message : String(e)
    }
    finally {
      busy = false
    }
  }

  function clearKey(startNew = false) {
    create = startNew
    passphrase = confirm = ''
    keyFile = undefined
    message = ''
    issuer = undefined
    firmware = []
  }

  async function unlock() {
    if (newBackup && confirm !== passphrase) throw new Error('The passphrases do not match.')
    if (keyFile && keyFile.size > 1024) throw new Error('Choose a signing key file.')
    const source = keyFile && new Uint8Array(await keyFile.arrayBuffer())
    const backup = newBackup ? await createBackup(passphrase, source) : source
    if (!backup) throw new Error('Choose a signing key file.')
    const key = await openBackup(backup, passphrase)
    if (newBackup) await save('release.rmkkey', backup)
    clearKey()
    issuer = key
  }

  async function publish() {
    if (!issuer) return
    const inputs = await Promise.all(firmware.map(async file => new Uint8Array(await file.arrayBuffer())))
    const data = await signPackage(name, inputs, issuer)
    await save('keyboard.rmkpack', data)
  }

  async function prepare() {
    if (!trusted || !release) return
    const bundle = await parsePackage(new Uint8Array(await release.arrayBuffer()))
    ready = { name: bundle.name, files: initialImages(bundle, new Uint8Array(await trusted.arrayBuffer())) }
    await Promise.all(bundle.roles.map(([image]) => remember(bundle.key, image)))
  }
</script>

<details ontoggle={(event) => {
  if (busy) event.currentTarget.open = true
  expanded = event.currentTarget.open
  if (!expanded) {
    trusted = release = undefined
    ready = undefined
    clearKey()
  }
}}>
  <summary>Publisher tools</summary>
  {#if expanded}
    <Segmented
      variant='compact'
      label='Publisher tools'
      items={tabs}
      value={tab}
      disabled={busy}
      onchange={(next) => {
        tab = next
        trusted = release = undefined
        ready = undefined
        clearKey()
      }}
    />
    <fieldset disabled={busy}>
      {#if tab === 'factory'}
        <p>Use a public key obtained separately from the release. Only install these files with the board’s trusted bootloader and matching layout.</p>
        <label>
          Trusted public key
          <input type='file' accept='.pub' onchange={(e) => {
            trusted = e.currentTarget.files?.[0]
            ready = undefined
            message = ''
          }} />
        </label>
        <label>
          Firmware package
          <input type='file' accept='.rmkpack' onchange={(e) => {
            release = e.currentTarget.files?.[0]
            ready = undefined
            message = ''
          }} />
        </label>
        {#if ready}
          <p>For {ready.name}, install all listed files for each part together.</p>
          {#each ready.files.filter(file => file.name.endsWith('.bin')) as app (app.name)}
            {@const role = app.name.split('.')[0]}
            <div class='flex flex-wrap items-center justify-between gap-2'>
              <b>{role === '0' ? 'Main keyboard' : `Peripheral ${role}`}</b>
              <div class='flex flex-wrap gap-2'>
                {#each ready.files.filter(file => file.name.startsWith(`${role}.`)) as file (file.name)}
                  <Button onclick={() => perform(() => save(file.name, file.data))}>Save {file.name}</Button>
                {/each}
              </div>
            </div>
          {/each}
        {:else}
          <div><Button variant='brand' disabled={!trusted || !release} onclick={() => perform(prepare)}>Prepare files</Button></div>
        {/if}
      {:else if issuer}
        <div class='flex flex-wrap items-center gap-2'>
          <b>Signing key {hex(issuer.key).slice(0, 12)}</b>
          <Button onclick={() => perform(async () => { if (issuer) await save('release.pub', issuer.key) })}>Save public key</Button>
          <Button onclick={() => clearKey()}>Lock</Button>
        </div>
        <p>Back up your encrypted key offline. Build all roles with this public key and include both images for each fixed-slot role.</p>
        <label>
          Product name
          <input type='text' bind:value={name} placeholder='Exact keyboard name' autocomplete='off' />
        </label>
        <label>
          Application images
          <input type='file' multiple accept='.bin' onchange={e => firmware = Array.from(e.currentTarget.files ?? [])} />
        </label>
        <div>
          <Button variant='brand' disabled={!name.trim() || !firmware.length} onclick={() => perform(publish)}>
            Sign and save package
          </Button>
        </div>
      {:else}
        {#if create}
          <p>Use a new key only for a new project. Save the encrypted backup offline. Losing the key or passphrase requires reinstalling every board.</p>
        {:else}
          <label>
            Signing key
            <input type='file' accept='.rmkkey,.seed' onchange={e => keyFile = e.currentTarget.files?.[0]} />
          </label>
          <p>{migrate ? 'Choose a passphrase to save an encrypted copy of this seed.' : 'Open an encrypted .rmkkey backup or migrate a 32-byte .seed file locally.'}</p>
        {/if}
        <label>
          Passphrase
          <input type='password' bind:value={passphrase} autocomplete={newBackup ? 'new-password' : 'current-password'} placeholder={newBackup ? 'At least 12 characters' : ''} />
        </label>
        {#if newBackup}
          <label>
            Confirm
            <input type='password' bind:value={confirm} autocomplete='new-password' />
          </label>
        {/if}
        <div class='flex flex-wrap items-center gap-2'>
          <Button variant='brand' disabled={(!create && !keyFile) || !passphrase} onclick={() => perform(unlock)}>
            {newBackup ? 'Save encrypted backup' : 'Unlock key'}
          </Button>
          <Button onclick={() => clearKey(!create)}>{create ? 'Use existing key' : 'Create a key'}</Button>
        </div>
      {/if}
    </fieldset>
    {#if message}<p role='alert'>{message}</p>{/if}
  {/if}
</details>

<style>
  details { border-top: 1px solid var(--panel-edge); margin-top: 10px; color: var(--label-ink); }
  summary { cursor: pointer; font-size: 12.5px; padding-block: 14px; }
  fieldset { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-block: 16px 8px; }
  p { font-size: 12px; line-height: 1.5; }
  p[role=alert] { color: hsl(var(--destructive)); }
  label { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
  input { padding: 6px 10px; background: var(--field-face); color: var(--control-ink); border-radius: 7px; box-shadow: var(--field-shadow); width: min(100%, 310px); min-width: 0; font-size: 12px; }
  input:focus-visible { outline: 2px solid var(--accent-line); }
  input::file-selector-button { color: var(--text-ink); font-weight: 560; cursor: pointer; margin-right: 12px; }
</style>
