<script lang='ts'>
  import logo from '../assets/img/logo.svg'
  import Button from '../components/ui/Button.svelte'
  import FieldRow from '../components/ui/FieldRow.svelte'
  import ScreenScroll from '../components/ui/ScreenScroll.svelte'
  import Select from '../components/ui/Select.svelte'
  import { ACCENTS, theme } from '../lib/theme.svelte'
  import { deviceStore } from '../stores'

  let custom = $state(false)
  let hex = $state(theme.accent)
  let invalidHex = $state(false)
  const baseId = $props.id()
  const schemeId = `${baseId}-scheme`
  const accentId = `${baseId}-accent`
  const hexId = `${baseId}-hex`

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

<ScreenScroll title='Settings' narrow>
  <section>
    <h2>Appearance</h2>
    <FieldRow label='Color scheme' for={schemeId}>
      <Select
        id={schemeId}
        label='Color scheme'
        items={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        value={theme.value}
        onchange={v => theme.set(v === 'dark' ? 'dark' : 'light')}
      />
    </FieldRow>
    <FieldRow label='Accent color' for={accentId}>
      <Select
        id={accentId}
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
        <FieldRow label='Hex color' for={hexId}>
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
            id={hexId}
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

  <section>
    <h2>Startup</h2>
    <button
      class='desktop-hover settings-row settings-switch-row'
      type='button'
      role='switch'
      aria-checked={deviceStore.autoConnect}
      onclick={() => deviceStore.setAutoConnect(!deviceStore.autoConnect)}
    >
      <span>Connect on launch</span>
      <span class='desktop-switch' aria-hidden='true'></span>
    </button>
  </section>

  <section>
    <h2>About</h2>
    <div class='about-app'>
      <img src={logo} alt='' width={54} height={27} />
      <b>RMK GUI</b>
    </div>
  </section>
</ScreenScroll>
