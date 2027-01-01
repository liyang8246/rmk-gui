import type { Result } from 'neverthrow'
import type { KeyboardBackup } from '../../lib/backup'
import type {
  AutoMouseLayer,
  BehaviorConfig,
  Combo,
  ConnectedDevice,
  DeviceCapabilities,
  EncoderAction,
  Fork,
  KeyAction,
  LockStatus,
  MacroOp,
  Morse,
  RynkClient,
  StickyProfile,
  StorageResetMode,
} from '../../rynk'
import type { KeyboardError } from './errors'
import type { ConnectionState, KeyboardConfig, KeyboardDevice, KeyboardStatus } from './types'
import { err, errAsync, ok, okAsync, ResultAsync } from 'neverthrow'
import { DEFAULT_STICKY_PROFILE } from '../../lib/action-eq'
import { sameDevice } from '../../lib/auto-mouse'
import { keyGroupFits } from '../../lib/key-groups'
import { validateMacro } from '../../lib/macro-validate'
import { loadTapHoldProfileIds, referencedProfileIds, saveTapHoldProfileIds, tapHoldProfileId } from '../../lib/morse-profiles'
import { stickyProfile } from '../../lib/sticky'
import { toast } from '../../lib/toast.svelte'
import { connectClient } from '../../rynk'
import { transportError, withDeadline } from '../../rynk/deadline'
import { createDemoKeyboard } from './demo'
import { describeKeyboardError, explainKeyboardError, toKeyboardError } from './errors'

const session = {
  client: null as RynkClient | null,
  connected: null as ConnectedDevice | null,
  chain: Promise.resolve() as Promise<void>,
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  endingClient: null as RynkClient | null,
  // Held so teardown can await the parked next_topic() before freeing the client.
  topicLoop: null as Promise<void> | null,
}

function notConnected<T>(): ResultAsync<T, KeyboardError> {
  return errAsync<T, KeyboardError>({ type: 'invalid', cause: 'not connected' })
}

interface Mutation {
  matches?: (c: RynkClient, before: KeyboardConfig) => Promise<boolean | { cause: string | null, fresh: KeyboardConfig }>
  update: (current: KeyboardConfig) => Partial<KeyboardConfig>
  call: (c: RynkClient) => Promise<void>
  paged?: boolean
  defer?: boolean
  bindings?: KeyAction[]
}

// WASM records can omit unset fields or return their properties in a different order.
function sameRecord(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameRecord(item, b[i]))
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  return Object.keys({ ...left, ...right }).every(key => sameRecord(left[key], right[key]))
}

function replaceAt<T>(items: T[], index: number, value: T): T[] {
  const next = items.slice()
  next[index] = value
  return next
}

// Older WASM drivers share one waiter between all pending JavaScript requests.
function readWindow(client: RynkClient & { readonly max_in_flight?: number }): number {
  return client.max_in_flight ?? 1
}

async function readGroup<T extends unknown[]>(
  client: RynkClient,
  ...reads: { [K in keyof T]: () => Promise<T[K]> }
): Promise<T> {
  const window = readWindow(client)
  const values = []
  for (let start = 0; start < reads.length; start += window) {
    const batch = reads.slice(start, start + window)
    // Every pending read borrows the WASM client until it settles.
    const results = await Promise.allSettled(batch.map(read => read()))
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        values.push(result.value)
        continue
      }
      const error = toKeyboardError(result.reason)
      if (batch.length === 1 || error.type !== 'rynk' || error.code !== 'Busy') throw result.reason
      // A pipelined request can leave too little space for this reply. Retry it alone.
      values.push(await batch[i]!())
    }
  }
  return values as T
}

async function readSlots<T>(client: RynkClient, count: number, read: (index: number) => Promise<T | undefined>): Promise<T[]> {
  const slots: T[] = []
  const window = readWindow(client)
  for (let start = 0; start < count; start += window) {
    const size = Math.min(window, count - start)
    const batch = await readGroup(client, ...Array.from({ length: size }, (_, i) => () => read(start + i)))
    for (const slot of batch) {
      if (slot === undefined) return slots
      slots.push(slot)
    }
  }
  return slots
}

async function fetchKeymap(client: RynkClient, caps: DeviceCapabilities): Promise<KeyAction[][][]> {
  const keymap: KeyAction[][][] = []
  // read_all_keymap pages the whole thing; a single get_keymap_bulk caps at
  // max_bulk_keys and silently drops the tail of a larger layer.
  const flat = await client.read_all_keymap()
  const expected = caps.num_layers * caps.num_rows * caps.num_cols
  if (flat.length !== expected)
    throw new Error(`keymap: got ${flat.length} actions, expected ${expected}`)
  for (let layer = 0; layer < caps.num_layers; layer++) {
    const rows: KeyAction[][] = []
    for (let r = 0; r < caps.num_rows; r++) {
      const start = (layer * caps.num_rows + r) * caps.num_cols
      rows.push(flat.slice(start, start + caps.num_cols))
    }
    keymap.push(rows)
  }
  return keymap
}

async function fetchEncoders(client: RynkClient, caps: DeviceCapabilities): Promise<EncoderAction[][]> {
  const encoders: EncoderAction[][] = []
  for (let e = 0; e < caps.num_encoders; e++) {
    encoders.push(await readSlots(client, caps.num_layers, l => client.get_encoder(e, l)))
  }
  return encoders
}

function macroBytes(macros: readonly MacroOp[][]): number {
  const client = session.client
  return client ? macros.reduce((sum, ops) => sum + client.macro_size(ops), 0) : 0
}

const MACRO_MEMORY_FULL = 'Not enough macro memory on this keyboard'
const KEY_GROUP_FULL = 'This keyboard has no room for more keys.'

async function fetchConfig(
  client: RynkClient,
  caps: DeviceCapabilities,
  initial?: [BehaviorConfig, number],
): Promise<KeyboardConfig> {
  const [behavior, defaultLayer] = initial ?? await readGroup(client, () => client.get_behavior(), () => client.get_default_layer())
  const keymap = await fetchKeymap(client, caps)
  const encoders = await fetchEncoders(client, caps)
  const [combos, morses, stickyDefault] = await readGroup(
    client,
    () => client.read_all_combos(),
    () => client.read_all_morses(),
    () => client.get_sticky_profile(DEFAULT_STICKY_PROFILE),
  )
  const stickyProfiles = await readSlots(client, caps.max_sticky_profiles, i => client.get_sticky_profile(i))
  const autoMouseLayers = await readSlots(client, caps.num_auto_mouse_layers, i => client.get_auto_mouse_layer(i))
  const forks = await readSlots(client, caps.max_forks, async (i) => {
    try {
      return await client.get_fork(i)
    }
    catch (cause) {
      // The live table can be shorter than its advertised capacity.
      const error = toKeyboardError(cause)
      if (error.type === 'rynk' && error.code === 'Invalid') return undefined
      throw cause
    }
  })
  const macros = await readSlots(client, caps.max_macros, i => client.read_macro(i))
  return { autoMouseLayers, behavior, combos, defaultLayer, encoders, forks, keymap, macros, morses, stickyDefault, stickyProfiles }
}

async function fetchStatus(client: RynkClient, caps: DeviceCapabilities): Promise<KeyboardStatus> {
  const [lockStatus, batteryStatus, currentLayer, ledIndicator] = await readGroup(
    client,
    () => client.get_lock_status(),
    () => client.get_battery_status(),
    () => client.get_current_layer(),
    () => client.get_led_indicator(),
  )
  const [sleepState, wpm, connectionStatus] = await readGroup(
    client,
    () => client.get_sleep_state(),
    () => client.get_wpm(),
    () => client.get_connection_status(),
  )
  const peripheralStatus = await readSlots(client, caps.num_split_peripherals, i => client.get_peripheral_status(i))
  return {
    batteryStatus,
    connectionStatus,
    currentLayer,
    ledIndicator,
    lockStatus,
    peripheralStatus,
    sleepState,
    wpm,
  }
}

class KeyboardStoreClass {
  #connection = $state.raw<ConnectionState | null>(null)
  #handshake?: AbortController
  #finalWrite?: (sent: Promise<void>) => void
  #onLayerChange?: () => void
  #revision = 0
  #writes = $state(0)
  #writeFailed = false
  #reloadVersion = $state(0)
  #syncing = $state(false)
  #device = $state.raw<KeyboardDevice | null>(null)
  #config = $state.raw<KeyboardConfig | null>(null)
  #tapHoldProfileIds = $state.raw<number[]>([])
  #importedProfiles: number[] = []
  #status = $state<KeyboardStatus | null>(null)

  get reloadVersion() { return this.#reloadVersion }
  get writing() { return this.#writes > 0 }
  get syncing() { return this.#syncing }
  get connection() { return this.#connection }
  get isDemo() { return this.#connection?.phase === 'demo' }
  get device() { return this.#device }
  get config() { return this.#config }
  get tapHoldProfileIds(): readonly number[] { return this.#tapHoldProfileIds }
  get status() { return this.#status }
  get macroBytes() { return this.#config ? macroBytes(this.#config.macros) : 0 }

  private enqueue<T>(
    fn: (client: RynkClient) => Promise<Result<T, KeyboardError>>,
    mode: 'read' | 'write' | 'profile' = 'read',
  ): ResultAsync<T, KeyboardError> {
    const client = session.client
    if (!client) return notConnected<T>()
    if (mode === 'write') this.#writes++
    let relocked = false
    const result = session.chain.then(async (): Promise<Result<T, KeyboardError>> => {
      if (session.client !== client || session.endingClient) return notConnected<T>()
      try {
        const reply = await fn(client).catch(cause => err<T, KeyboardError>(toKeyboardError(cause)))
        if (reply.isErr() && reply.error.type === 'rynk' && reply.error.code === 'Locked' && this.#status?.lockStatus.locked === false)
          relocked = (await client.get_lock_status()).locked
        return reply
      }
      catch (cause) {
        return err(toKeyboardError(cause))
      }
      finally {
        if (session.client === client) clearTimeout(session.timer)
      }
    })
    session.chain = result.then((reply) => {
      if (mode !== 'write') return
      this.#writes--
      if (reply.isErr()) this.#writeFailed = true
    })
    return new ResultAsync(result.then(async (r) => {
      if (session.client !== client || r.isOk()) return r
      const error = r.error
      if (error.type === 'transport') await this.handleDeath(client, error)
      // A receiver may stay enumerated after its keyboard loses the session.
      if (relocked || (error.type === 'rynk' && error.code === 'NotReady' && mode !== 'profile'))
        await this.handleDeath(client, toKeyboardError(transportError('keyboard session ended')))
      return r
    }))
  }

  private runCommand<T>(call: (c: RynkClient) => Promise<T>): ResultAsync<T, KeyboardError> {
    return this.enqueue(async client => ok(await call(client)))
  }

  private rememberTapHoldProfiles(bindings?: KeyAction[]): void {
    const added = bindings
      ? bindings.map(tapHoldProfileId).filter(id => id !== undefined)
      : referencedProfileIds(this.#config)
    if (!added.length) return
    const ids = [...new Set([...this.#tapHoldProfileIds, ...added])]
      .filter(id => !this.#importedProfiles.includes(id))
      .sort((a, b) => a - b)
    if (ids.length === this.#tapHoldProfileIds.length && ids.every((id, i) => id === this.#tapHoldProfileIds[i])) return
    this.#tapHoldProfileIds = ids
    if (this.#device && !this.isDemo) saveTapHoldProfileIds(this.#device, ids)
  }

  private async startTopicLoop(client: RynkClient): Promise<void> {
    try {
      while (session.client === client) {
        const event = await client.next_topic()
        if (session.client !== client) break
        if ('LayerChange' in event) {
          this.#status!.currentLayer = event.LayerChange
          // Releasing a momentary layer after DF can repeat the active layer number.
          this.#onLayerChange?.()
          continue
        }
        if ('WpmUpdate' in event) this.#status!.wpm = event.WpmUpdate
        else if ('ConnectionChange' in event) this.#status!.connectionStatus = event.ConnectionChange
        else if ('SleepState' in event) this.#status!.sleepState = event.SleepState
        else if ('LedIndicatorChange' in event) this.#status!.ledIndicator = event.LedIndicatorChange
        else if ('BatteryStatusChange' in event) this.#status!.batteryStatus = event.BatteryStatusChange
        else event satisfies never
      }
    } catch (e) {
      void this.handleDeath(client, toKeyboardError(e))
    }
  }

  private async handleDeath(client: RynkClient, cause: KeyboardError): Promise<void> {
    if (session.client !== client || session.endingClient === client) return
    const help = explainKeyboardError(cause)
    toast.error(help.title, help.hint)
    await this.teardown({ phase: 'error', label: this.#connection?.label ?? '', cause })
  }

  private async teardown(next: ConnectionState | null): Promise<void> {
    const client = session.client
    if (client && this.#connection?.phase === 'connected' && next?.phase !== 'error' && !session.endingClient) {
      // Let edits already shown in the UI reach the device before switching or disconnecting.
      this.#syncing = true
      await session.chain
      if (session.client !== client) return
      const lock = this.#status?.lockStatus
      if (lock && !lock.locked && lock.key_positions.length) {
        const locked = await this.runCommand(c => c.lock())
        if (session.client !== client) return
        if (locked.isErr()) toast.warning('Could not confirm that the keyboard locked.')
      }
    }
    this.#handshake?.abort()
    this.#handshake = undefined
    this.#finalWrite = undefined
    this.#onLayerChange = undefined
    const connected = session.connected
    const topicLoop = session.topicLoop
    const pending = session.chain
    session.connected = null
    session.client = null
    session.topicLoop = null
    session.chain = Promise.resolve()
    clearTimeout(session.timer)
    this.#syncing = false
    session.endingClient = null
    this.#connection = next
    this.#device = null
    this.#config = null
    this.#tapHoldProfileIds = []
    this.#importedProfiles = []
    this.#status = null
    // WASM borrows the client for both requests and the parked topic read.
    await connected?.link.close().catch(() => {})
    await Promise.all([pending, topicLoop])
    client?.free()
  }

  private async doInit(connected: ConnectedDevice): Promise<void> {
    session.connected = connected
    try {
      this.#connection = { phase: 'connecting', label: connected.label }

      const handshake = new AbortController()
      this.#handshake = handshake
      const { link } = connected
      let atBoundary = true
      const { client, major, minor } = await connectClient({
        label: link.label,
        close: () => link.close(),
        recv: async () => {
          const chunk = await link.recv()
          // An idle receiver terminates a lost keyboard session with an empty COBS frame.
          if (session.connected === connected && this.#device?.capabilities.dongle_profile !== undefined) {
            for (const byte of chunk) {
              if (!byte && atBoundary) return new Uint8Array()
              atBoundary = byte === 0
            }
          }
          return chunk
        },
        send: (frame) => {
          // The parked topic reader also sends a lone sync delimiter when the driver resumes.
          const sent = link.send(frame)
          if (frame.length <= 1 || session.connected !== connected || !session.client) return sent
          this.#finalWrite?.(sent)
          clearTimeout(session.timer)
          session.timer = setTimeout(() => {
            if (session.endingClient) void this.disconnect()
            else if (session.client) void this.handleDeath(session.client, toKeyboardError(transportError('request timed out')))
          }, 15_000)
          return sent
        },
      }, {
        signal: handshake.signal,
        onWaiting: (waiting) => {
          if (!handshake.signal.aborted)
            this.#connection = { phase: waiting ? 'waiting' : 'connecting', label: connected.label }
        },
      })
      if (handshake.signal.aborted) {
        client.free()
        throw handshake.signal.reason
      }
      session.client = client
      const ready = this.loadKeyboard(client, major, minor, connected.label)
      session.chain = ready.catch(() => {})
      await ready
      handshake.signal.throwIfAborted()
      this.#handshake = undefined
      clearTimeout(session.timer)
      session.topicLoop = this.startTopicLoop(client)
    }
    catch (e) {
      if (session.connected === connected)
        await this.teardown({ phase: 'error', label: connected.label, cause: toKeyboardError(e) })
      throw e
    }
  }

  private async loadKeyboard(client: RynkClient, major: number, minor: number, label: string) {
    const capabilities = await client.get_capabilities()
    const [info, layout, behavior, defaultLayer] = await readGroup(
      client,
      () => client.get_device_info(),
      () => client.get_layout(),
      () => client.get_behavior(),
      () => client.get_default_layer(),
    )
    const newConfig = await fetchConfig(client, capabilities, [behavior, defaultLayer])
    const newStatus = await fetchStatus(client, capabilities)
    // The firmware can retain the last client's unlocked state across handle changes.
    if (!newStatus.lockStatus.locked && newStatus.lockStatus.key_positions.length) {
      await client.lock()
      newStatus.lockStatus = await client.get_lock_status()
    }

    if (session.client !== client) return
    const newDevice: KeyboardDevice = {
      capabilities,
      info,
      version: { major, minor },
      layout,
    }
    this.#connection = { phase: 'connected', label: info.product_name.trim() || label }
    this.#device = newDevice
    this.#config = newConfig
    this.#tapHoldProfileIds = loadTapHoldProfileIds(newDevice)
    this.#importedProfiles = loadTapHoldProfileIds(newDevice, true)
    this.rememberTapHoldProfiles()
    this.#status = newStatus
  }

  initStore(connected: ConnectedDevice): ResultAsync<void, KeyboardError> {
    return ResultAsync.fromThrowable(() => this.doInit(connected), toKeyboardError)()
  }

  startDemo() {
    if (session.connected || this.isDemo) return
    const { device, config } = createDemoKeyboard()
    this.#connection = { phase: 'demo', label: device.info.product_name }
    this.#device = device
    this.#config = config
    this.rememberTapHoldProfiles()
  }

  async resetStore(): Promise<void> {
    await this.teardown(null)
  }

  async closeWindow(commit: () => void) {
    this.#writeFailed = false
    commit()
    this.#syncing = true
    await session.chain
    if (this.#writeFailed) {
      this.#syncing = false
      return false
    }
    await this.disconnect()
    return true
  }

  // Keep the device label for reconnect.
  async disconnect(): Promise<void> {
    await this.teardown(
      this.#connection ? { phase: 'disconnected', label: this.#connection.label } : null,
    )
  }

  private async reload(client: RynkClient, imported = false) {
    if (session.client !== client || !this.#device) return
    try {
      const config = await fetchConfig(client, this.#device.capabilities)
      if (session.client !== client) return
      this.#config = config
      this.#reloadVersion++
      if (imported) {
        // The firmware stores a reference even if the compiled profile is absent.
        this.#importedProfiles = referencedProfileIds(config).filter(id => !this.#tapHoldProfileIds.includes(id))
        saveTapHoldProfileIds(this.#device, this.#importedProfiles, true)
      }
      else {
        this.rememberTapHoldProfiles()
      }
    }
    catch (cause) {
      void this.handleDeath(client, toKeyboardError(cause))
      throw cause
    }
  }

  private rejectWrite(cause: string): ResultAsync<void, KeyboardError> {
    this.#writeFailed = true
    return errAsync({ type: 'invalid', cause })
  }

  private runMutation(m: Mutation): ResultAsync<void, KeyboardError> {
    const snapshot = this.#config
    if (!snapshot) return notConnected()
    if (this.#syncing) return this.rejectWrite('Wait for the keyboard settings to finish syncing.')
    // Present queued edits immediately so the next change builds on them.
    if (!m.defer) this.#config = { ...snapshot, ...m.update(snapshot) }
    if (this.isDemo) {
      if (m.bindings) this.rememberTapHoldProfiles(m.bindings)
      return okAsync(undefined)
    }
    const revision = this.#revision
    return this.enqueue<void>(async (client) => {
      if (revision !== this.#revision) return this.rejectWrite('A previous edit failed. Please retry your changes.')
      let error: KeyboardError | void
      let fresh: KeyboardConfig | undefined
      try {
        const match = this.#device?.capabilities.ble_enabled && m.matches ? await m.matches(client, snapshot) : true
        const checked = typeof match === 'object' ? match : undefined
        fresh = checked?.fresh
        // No later edit can depend on an update that has not been shown yet.
        if (m.defer && checked?.cause) return this.rejectWrite(checked.cause)
        if (!match || checked?.cause) {
          error = { type: 'invalid', cause: checked?.cause ?? 'This setting changed on the keyboard. Check the refreshed value and try again.' }
        }
        else {
          if (m.defer) {
            if (!this.#config || session.client !== client) return notConnected()
            this.#config = { ...this.#config, ...m.update(this.#config) }
          }
          error = await m.call(client)
        }
      }
      catch (cause) {
        error = toKeyboardError(cause)
      }
      if (!error) {
        if (session.client === client && m.bindings) this.rememberTapHoldProfiles(m.bindings)
        return ok(undefined)
      }
      if (session.client === client) {
        this.#revision++
        this.#config = fresh ?? snapshot
        if ((!fresh && error.type === 'invalid') || (error.type === 'rynk' && error.code === 'StorageFault') || m.paged) {
          this.#syncing = true
          await this.reload(client).catch(() => {})
          if (session.client === client) this.#syncing = false
        }
      }
      return err(error)
    }, 'write')
  }

  setKey(
    layer: number,
    row: number,
    col: number,
    action: KeyAction,
  ): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')
    const layerArr = this.#config.keymap[layer]
    if (!layerArr) return this.rejectWrite(`layer ${layer} out of range`)
    const rowArr = layerArr[row]
    if (!rowArr) return this.rejectWrite(`row ${row} out of range`)
    if (col < 0 || col >= rowArr.length) return this.rejectWrite(`col ${col} out of range`)

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_key(layer, row, col), before.keymap[layer]![row]![col]),
      update: ({ keymap }) => {
        const rows = keymap[layer]!
        const cells = replaceAt(rows[row]!, col, action)
        return { keymap: replaceAt(keymap, layer, replaceAt(rows, row, cells)) }
      },
      bindings: [action],
      call: c => c.set_key(layer, row, col, action),
    })
  }

  setKeymap(keymap: KeyAction[][][]): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return this.rejectWrite('not connected')
    if (keymap.length !== caps.num_layers)
      return this.rejectWrite(`keymap: ${keymap.length} layers, expected ${caps.num_layers}`)
    for (const [l, rows] of keymap.entries()) {
      if (rows.length !== caps.num_rows)
        return this.rejectWrite(`keymap layer ${l}: ${rows.length} rows, expected ${caps.num_rows}`)
      for (const [r, row] of rows.entries()) {
        if (row.length !== caps.num_cols)
          return this.rejectWrite(`keymap layer ${l} row ${r}: ${row.length} cols, expected ${caps.num_cols}`)
      }
    }
    // Layer-major, row-major — the order read_all_keymap returns.
    const flat = keymap.flat(2)

    return this.runMutation({
      update: () => ({ keymap }),
      bindings: flat,
      paged: true,
      call: c => c.write_all_keymap(flat),
    })
  }

  setCombo(index: number, combo: Combo): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')
    if (index < 0 || index >= this.#config.combos.length) return this.rejectWrite(`combo ${index} out of range`)
    if (combo.output === 'Transparent') return this.rejectWrite('A combo cannot fall through to another layer')

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_combo(index), before.combos[index]),
      update: ({ combos }) => ({ combos: replaceAt(combos, index, combo) }),
      bindings: [...combo.actions, combo.output],
      call: c => c.set_combo(index, combo),
    })
  }

  setMorse(index: number, morse: Morse): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')
    if (index < 0 || index >= this.#config.morses.length) return this.rejectWrite(`morse ${index} out of range`)

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_morse(index), before.morses[index]),
      update: ({ morses }) => ({ morses: replaceAt(morses, index, morse) }),
      call: c => c.set_morse(index, morse),
    })
  }

  setFork(index: number, fork: Fork): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')
    if (index < 0 || index >= this.#config.forks.length) return this.rejectWrite(`fork ${index} out of range`)

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_fork(index), before.forks[index]),
      update: ({ forks }) => ({ forks: replaceAt(forks, index, fork) }),
      bindings: [fork.trigger, fork.positive_output, fork.negative_output],
      call: c => c.set_fork(index, fork),
    })
  }

  setEncoder(encoder: number, layer: number, action: EncoderAction): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')
    const layers = this.#config.encoders[encoder]
    if (!layers) return this.rejectWrite(`encoder ${encoder} out of range`)
    if (layer < 0 || layer >= layers.length) return this.rejectWrite(`layer ${layer} out of range`)

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_encoder(encoder, layer), before.encoders[encoder]![layer]),
      update: ({ encoders }) => ({
        encoders: replaceAt(encoders, encoder, replaceAt(encoders[encoder]!, layer, action)),
      }),
      bindings: [action.clockwise, action.counter_clockwise],
      call: c => c.set_encoder(encoder, layer, action),
    })
  }

  watchDefaultLayer() {
    if (!session.client) return
    let queued = false
    const refresh = () => {
      if (queued || globalThis.document?.hidden) return
      queued = true
      void this.runCommand(async (c) => {
        queued = false
        const defaultLayer = await c.get_default_layer()
        if (session.client === c && this.#config && this.#config.defaultLayer !== defaultLayer)
          this.#config = { ...this.#config, defaultLayer }
      })
    }
    this.#onLayerChange = refresh
    refresh()
    // A toggled layer can mask a default-layer change without emitting any topic.
    const timer = setInterval(refresh, 5000)
    globalThis.document?.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      globalThis.document?.removeEventListener('visibilitychange', refresh)
      this.#onLayerChange = undefined
    }
  }

  setDefaultLayer(layer: number): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return this.rejectWrite('not connected')
    if (layer < 0 || layer >= caps.num_layers) return this.rejectWrite(`layer ${layer} out of range`)

    return this.runMutation({
      update: () => ({ defaultLayer: layer }),
      call: c => c.set_default_layer(layer),
    })
  }

  refreshMacros() {
    const before = this.#config?.macros
    if (!before) return notConnected<void>()
    return this.runCommand(async (c) => {
      const macros = await readSlots(c, before.length, i => c.read_macro(i))
      if (session.client === c && this.#config?.macros === before)
        this.#config = { ...this.#config, macros }
    })
  }

  setMacro(index: number, ops: MacroOp[]): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return this.rejectWrite('not connected')
    if (!caps.macros_writable) return this.rejectWrite('Macros are read-only on this keyboard')
    if (!Number.isInteger(index) || index < 0 || index >= caps.max_macros) return this.rejectWrite('Macro index out of range')
    const before = this.#config.macros
    const validate = (macros: MacroOp[][]) => {
      const changed = new Set(macros.flatMap((slot, i) => sameRecord(slot, before[i]) ? [] : [i]))
      if (changed.has(index)) return 'Macro changed. Review the refreshed slot and try again.'
      return validateMacro(ops, macros, index, changed)
        ?? (macroBytes(replaceAt(macros, index, ops)) > caps.macro_space_size ? MACRO_MEMORY_FULL : null)
    }
    const error = validate(before)
    if (error && (!caps.ble_enabled || error !== MACRO_MEMORY_FULL)) return this.rejectWrite(error)
    return this.runMutation({
      defer: !!error,
      matches: async (c, snapshot) => {
        const live = await readSlots(c, before.length, i => c.read_macro(i))
        if (error && this.#config?.macros !== before)
          return { cause: 'Macros changed. Review the current slots and try again.', fresh: snapshot }
        if (!error && sameRecord(live, snapshot.macros)) return true
        const cause = validate(live)
        if (session.client === c && this.#config) {
          // Keep optimistic edits queued while the other slots were being read.
          const merged = this.#config.macros.map((slot, i) => slot === snapshot.macros[i] ? live[i]! : slot)
          this.#config = { ...this.#config, macros: merged }
        }
        return { cause, fresh: { ...snapshot, macros: live } }
      },
      update: ({ macros }) => ({ macros: replaceAt(macros, index, ops) }),
      call: c => c.write_macro(index, ops),
    })
  }

  setBehavior(behavior: BehaviorConfig): ResultAsync<void, KeyboardError> {
    if (!this.#config) return this.rejectWrite('not connected')

    return this.runMutation({
      matches: async (c, before) => sameRecord(await c.get_behavior(), before.behavior),
      update: () => ({ behavior }),
      call: c => c.set_behavior(behavior),
    })
  }

  setStickyProfile(id: number, profile: StickyProfile): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return this.rejectWrite('not connected')
    const before = stickyProfile(this.#config, id)
    if (!before) return this.rejectWrite(`sticky profile ${id} out of range`)
    if (!keyGroupFits(this.#config, caps, before.ignore, profile.ignore)) return this.rejectWrite(KEY_GROUP_FULL)

    return this.runMutation({
      matches: async (c, snapshot) => sameRecord(await c.get_sticky_profile(id), stickyProfile(snapshot, id)),
      update: ({ stickyProfiles }) => id === DEFAULT_STICKY_PROFILE
        ? { stickyDefault: profile }
        : { stickyProfiles: replaceAt(stickyProfiles, id, profile) },
      call: c => c.set_sticky_profile(id, profile),
    })
  }

  setAutoMouseLayer(index: number, entry: AutoMouseLayer): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return this.rejectWrite('not connected')
    const entries = this.#config.autoMouseLayers
    const before = entries[index]
    if (!before) return this.rejectWrite(`auto mouse layer ${index} out of range`)
    // The firmware would silently use only the first entry for a device.
    if (entries.some((other, i) => i !== index && sameDevice(other, entry))) return this.rejectWrite('This device already has auto mouse settings.')
    if (!keyGroupFits(this.#config, caps, before.deactivate_except, entry.deactivate_except)) return this.rejectWrite(KEY_GROUP_FULL)

    return this.runMutation({
      matches: async (c, snapshot) => sameRecord(await c.get_auto_mouse_layer(index), snapshot.autoMouseLayers[index]),
      update: ({ autoMouseLayers }) => ({ autoMouseLayers: replaceAt(autoMouseLayers, index, entry) }),
      call: c => c.set_auto_mouse_layer(index, entry),
    })
  }

  lock(): ResultAsync<void, KeyboardError> {
    return this.runCommand(async (c) => {
      await c.lock()
      const status = await c.get_lock_status()
      if (!this.#status) return
      this.#status.lockStatus = status
    })
  }

  unlockPoll(): ResultAsync<LockStatus, KeyboardError> {
    return this.runCommand(async (c) => {
      const status = await c.unlock_poll()
      if (this.#status && session.client === c) this.#status.lockStatus = status
      return status
    })
  }

  openMatrixTester() {
    const client = session.client
    return () => this.runCommand(async c =>
      c === client && this.#status?.lockStatus.locked === false ? c.get_matrix_state() : null)
  }

  previewImport(backup: KeyboardBackup): ResultAsync<string[], string> {
    return this.restore(backup, 'preview').mapErr(describeKeyboardError)
  }

  importConfig(backup: KeyboardBackup, confirmedNotes?: string[]): ResultAsync<string[], KeyboardError> {
    return this.restore(backup, 'apply', confirmedNotes)
  }

  private restore(backup: KeyboardBackup, mode: 'preview' | 'apply', confirmedNotes?: string[]): ResultAsync<string[], KeyboardError> {
    const device = this.#device
    if (!session.client || !device) return notConnected()
    if (this.#syncing) return errAsync({ type: 'invalid', cause: 'A restore is already in progress.' })
    this.#syncing = true
    return this.enqueue<string[]>(async (c) => {
      try {
        const { prepareRestore } = await import('../../lib/restore')
        const caps = device.capabilities
        const layout = mode === 'preview' ? device.layout : await c.get_layout()
        // USB and BLE can edit the same device. Macro writes also depend on current slot sizes.
        const current = () => caps.ble_enabled || caps.max_macros ? fetchConfig(c, caps) : this.#config!
        const plan = await prepareRestore(backup, layout, caps, this.#tapHoldProfileIds, current, ops => c.macro_size(ops))
        if (plan.isErr()) return err({ type: 'invalid', cause: plan.error })
        const config = plan.value
        if (mode === 'preview') return ok(config.notes)
        if (confirmedNotes && (confirmedNotes.length !== config.notes.length || config.notes.some(note => !confirmedNotes.includes(note))))
          return err({ type: 'invalid', cause: 'Keyboard settings changed. Select the backup again to review the new adjustments.' })
        try {
          await c.set_behavior(config.behavior)
          for (const write of config.keyGroupWrites) {
            if ('profile' in write) await c.set_sticky_profile(write.index, write.profile)
            else await c.set_auto_mouse_layer(write.index, write.entry)
          }
          await c.set_default_layer(config.defaultLayer)
          await c.write_all_keymap(config.keymap.flat(2))
          await c.write_all_combos(config.combos)
          await c.write_all_morses(config.morses)
          for (const [i, fork] of config.forks.entries()) await c.set_fork(i, fork)
          for (const [e, layers] of config.encoders.entries()) {
            for (const [l, action] of layers.entries()) await c.set_encoder(e, l, action)
          }
          for (const { index, ops } of config.macroWrites) await c.write_macro(index, ops)
        }
        catch (cause) {
          const error = toKeyboardError(cause)
          if (error.type !== 'transport') await this.reload(c, true).catch(() => {})
          return err(error)
        }
        await this.reload(c, true)
        return ok(config.notes)
      }
      finally {
        if (session.client === c) this.#syncing = false
      }
    }, mode === 'apply' ? 'write' : 'read')
  }

  exportConfig(): ResultAsync<KeyboardConfig, KeyboardError> {
    if (this.isDemo) return okAsync(this.#config!)
    const caps = this.#device?.capabilities
    if (!caps) return notConnected()
    return this.runCommand(client => fetchConfig(client, caps))
  }

  refreshPeripherals() {
    const status = this.#status
    if (!status?.peripheralStatus.length) return okAsync(undefined)
    return this.runCommand(async (client) => {
      status.peripheralStatus = await readSlots(client, status.peripheralStatus.length, i => client.get_peripheral_status(i))
    })
  }

  switchBleProfile(slot: number): ResultAsync<void, KeyboardError> {
    return this.bleProfileCmd(slot, (c, s) => c.switch_ble_profile(s))
  }

  clearBleProfile(slot: number): ResultAsync<void, KeyboardError> {
    return this.bleProfileCmd(slot, (c, s) => c.clear_ble_profile(s))
  }

  disconnectBleProfile(slot: number): ResultAsync<void, KeyboardError> {
    return this.bleProfileCmd(slot, (c, s) => c.disconnect_ble_profile(s))
  }

  private bleProfileCmd(
    slot: number,
    call: (c: RynkClient, slot: number) => Promise<void>,
  ): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!caps) return notConnected<void>()
    if (!caps.ble_enabled) return this.rejectWrite('device has no BLE')
    if (!Number.isInteger(slot) || slot < 0 || (slot >= caps.num_ble_profiles && slot !== caps.dongle_profile))
      return this.rejectWrite(`ble profile ${slot} out of range`)
    // Profile commands acknowledge queueing. ConnectionChange supplies the resulting state.
    return this.enqueue<void>(async (c) => {
      await call(c, slot)
      return ok(undefined)
    }, 'profile')
  }

  reboot(): ResultAsync<void, KeyboardError> {
    return this.endSession(c => c.reboot())
  }

  bootloaderJump(): ResultAsync<void, KeyboardError> {
    return this.endSession(c => c.bootloader_jump())
  }

  // A full wipe can reboot the keyboard before it replies.
  storageReset(mode: StorageResetMode): ResultAsync<void, KeyboardError> {
    if (!this.#device) return notConnected<void>()
    if (mode === 'Full') return this.endSession(c => c.storage_reset(mode), true)
    return this.runCommand(async (c) => {
      await c.storage_reset(mode)
      await this.reload(c)
    })
  }

  // A reboot can drop the transport before a reply arrives.
  private endSession(call: (c: RynkClient) => Promise<void>, expectsReply = false): ResultAsync<void, KeyboardError> {
    const owner = session.client
    const label = this.#connection?.label ?? ''
    // Never rejects: a close() fault must not mask the command's own outcome.
    const close = () => ResultAsync.fromSafePromise(
      session.client === owner ? this.teardown({ phase: 'disconnected', label }) : Promise.resolve(),
    )
    return this.runCommand(async (client) => {
      session.endingClient = client
      if (expectsReply) return call(client)
      // Reboot and bootloader jump resolve when enqueued, before the driver writes the frame.
      const sent = new Promise<void>((resolve) => {
        this.#finalWrite = resolve
      })
      try {
        await withDeadline(Promise.all([call(client), sent]), 5000, 'restart write timed out')
      }
      finally {
        if (session.client === client) this.#finalWrite = undefined
      }
    })
      .andThrough(close)
      .orElse((error) => {
        if (error.type === 'invalid' || (error.type === 'rynk' && error.code === 'Locked')) {
          if (session.client === owner) session.endingClient = null
          return errAsync<void, KeyboardError>(error)
        }
        return close().andThen(() => errAsync<void, KeyboardError>(error))
      })
  }
}

export const keyboardStore = new KeyboardStoreClass()
