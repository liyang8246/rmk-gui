import type { Result } from 'neverthrow'
import type { KeyboardBackup } from '../../lib/backup'
import type {
  BehaviorConfig,
  Combo,
  ConnectedDevice,
  DeviceCapabilities,
  EncoderAction,
  Fork,
  KeyAction,
  LockStatus,
  MacroOp,
  MatrixState,
  Morse,
  RynkClient,
  StorageResetMode,
} from '../../rynk'
import type { KeyboardError } from './errors'
import type { ConnectionState, KeyboardConfig, KeyboardDevice, KeyboardStatus } from './types'
import { err, errAsync, ok, okAsync, ResultAsync } from 'neverthrow'
import { validateMacro } from '../../lib/macro-validate'
import { loadTapHoldProfileIds, referencedProfileIds, saveTapHoldProfileIds, tapHoldProfileId } from '../../lib/morse-profiles'
import { toast } from '../../lib/toast.svelte'
import { connectClient } from '../../rynk'
import { createDemoKeyboard } from './demo'
import { explainKeyboardError, toKeyboardError } from './errors'

type MatrixTestMode = 'Start' | 'Sample' | 'Stop'
interface MatrixCapture {
  matrix_test?: (mode: MatrixTestMode) => Promise<{ pressed: MatrixState, tested: MatrixState }>
}

const session = {
  client: null as RynkClient | null,
  connected: null as ConnectedDevice | null,
  chain: Promise.resolve() as Promise<void>,
  topicsReady: false,
  endingClient: null as RynkClient | null,
  // Held so teardown can await the parked next_topic() before freeing the client.
  topicLoop: null as Promise<void> | null,
  // Set at init so enqueue() can report a dead link without reaching into the store.
  onDeath: null as ((cause: KeyboardError) => void) | null,
}

function notConnected<T>(): ResultAsync<T, KeyboardError> {
  return errAsync<T, KeyboardError>({ type: 'invalid', cause: 'not connected' })
}

function enqueue<T>(
  fn: () => PromiseLike<Result<T, KeyboardError>>,
): ResultAsync<T, KeyboardError> {
  const result: Promise<Result<T, KeyboardError>> = session.chain
    .then(() => fn())
    .then(
      (r: Result<T, KeyboardError>) => r,
      (e: unknown) => err<T, KeyboardError>(toKeyboardError(e)),
    )
    .then((r: Result<T, KeyboardError>) => {
      // A dead link never recovers, so drop the session rather than leave a
      // connected-looking store the user can keep editing.
      if (r.isErr() && r.error.type === 'transport') session.onDeath?.(r.error)
      return r
    })
  session.chain = result.then(
    () => {},
    () => {},
  )
  return new ResultAsync(result)
}

/// Commands and reads that need no optimistic update or rollback.
function runCommand<T>(call: (c: RynkClient) => Promise<T>): ResultAsync<T, KeyboardError> {
  return enqueue(() => {
    const client = session.client
    // Checked inside the chain, not at enqueue time: the link can die while queued.
    if (!client) return notConnected<T>()
    return ResultAsync.fromThrowable(() => call(client), toKeyboardError)()
  })
}

interface Mutation {
  update: (current: KeyboardConfig) => Partial<KeyboardConfig>
  call: (c: RynkClient) => Promise<void>
  bindings?: KeyAction[]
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

/// Bytes of the keyboard's macro memory `macros` take; the slots share `macro_space_size`.
function macroBytes(macros: readonly MacroOp[][]): number {
  const client = session.client
  return client ? macros.reduce((sum, ops) => sum + client.macro_size(ops), 0) : 0
}

const MACRO_MEMORY_FULL = 'Not enough macro memory on this keyboard'

async function fetchConfig(
  client: RynkClient,
  caps: DeviceCapabilities,
  initial?: [BehaviorConfig, number],
): Promise<KeyboardConfig> {
  const [behavior, defaultLayer] = initial ?? await readGroup(client, () => client.get_behavior(), () => client.get_default_layer())
  const keymap = await fetchKeymap(client, caps)
  const encoders = await fetchEncoders(client, caps)
  const [combos, morses] = await readGroup(client, () => client.read_all_combos(), () => client.read_all_morses())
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
  return { behavior, combos, defaultLayer, encoders, forks, keymap, macros, morses }
}

async function fetchStatus(client: RynkClient, caps: DeviceCapabilities): Promise<KeyboardStatus> {
  const [lockStatus, batteryStatus, currentLayer, ledIndicator] = await readGroup(
    client,
    () => client.get_lock_status(),
    () => client.get_battery_status(),
    () => client.get_current_layer(),
    () => client.get_led_indicator(),
  )
  // The firmware rejects matrix reads while locked.
  const [matrixState, sleepState, wpm, connectionStatus] = await readGroup(
    client,
    () => lockStatus.locked ? Promise.resolve(null) : client.get_matrix_state(),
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
    matrixState,
    peripheralStatus,
    sleepState,
    wpm,
  }
}

function invalid(cause: string): ResultAsync<void, KeyboardError> {
  return errAsync<void, KeyboardError>({ type: 'invalid', cause })
}

class KeyboardStoreClass {
  #connection = $state.raw<ConnectionState | null>(null)
  #handshake?: AbortController
  #device = $state.raw<KeyboardDevice | null>(null)
  #config = $state.raw<KeyboardConfig | null>(null)
  #tapHoldProfileIds = $state.raw<number[]>([])
  #status = $state<KeyboardStatus | null>(null)

  get connection() { return this.#connection }
  get isDemo() { return this.#connection?.phase === 'demo' }
  get device() { return this.#device }
  get config() { return this.#config }
  get tapHoldProfileIds(): readonly number[] { return this.#tapHoldProfileIds }
  get status() { return this.#status }
  /// Bytes the macros take of the keyboard's `macro_space_size`.
  get macroBytes() { return this.#config ? macroBytes(this.#config.macros) : 0 }

  private rememberTapHoldProfiles(bindings?: KeyAction[]): void {
    const added = bindings
      ? bindings.map(tapHoldProfileId).filter(id => id !== undefined)
      : referencedProfileIds(this.#config)
    if (!added.length) return
    const ids = [...new Set([...this.#tapHoldProfileIds, ...added])]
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
        if (!session.topicsReady) continue
        if ('LayerChange' in event) this.#status!.currentLayer = event.LayerChange
        else if ('WpmUpdate' in event) this.#status!.wpm = event.WpmUpdate
        else if ('ConnectionChange' in event) this.#status!.connectionStatus = event.ConnectionChange
        else if ('SleepState' in event) this.#status!.sleepState = event.SleepState
        else if ('LedIndicatorChange' in event) this.#status!.ledIndicator = event.LedIndicatorChange
        else if ('BatteryStatusChange' in event) this.#status!.batteryStatus = event.BatteryStatusChange
        else event satisfies never
      }
    } catch (e) {
      // next_topic() only rejects when the link dies. A teardown already in
      // flight nulls session.client first, so handleDeath no-ops in that case.
      await this.handleDeath(client, toKeyboardError(e), true)
    }
  }

  /// `fromTopicLoop` marks the caller as the topic loop itself, so teardown
  /// skips awaiting it — awaiting your own promise deadlocks.
  private async handleDeath(client: RynkClient, cause: KeyboardError, fromTopicLoop: boolean): Promise<void> {
    if (session.client !== client || session.endingClient === client) return
    // The one death the connect screen cannot report: the session was up and
    // ended on its own, so the user lands back there with no attempt of their
    // own to blame the failure on.
    const help = explainKeyboardError(cause)
    toast.error(help.title, help.hint)
    await this.teardown({ phase: 'error', label: this.#connection?.label ?? '', cause }, fromTopicLoop)
  }

  private async teardown(next: ConnectionState | null, fromTopicLoop = false): Promise<void> {
    this.#handshake?.abort()
    this.#handshake = undefined
    const connected = session.connected
    const client = session.client
    const topicLoop = fromTopicLoop ? null : session.topicLoop
    session.connected = null
    session.client = null
    session.topicLoop = null
    session.chain = Promise.resolve()
    session.topicsReady = false
    session.endingClient = null
    session.onDeath = null
    this.#connection = next
    this.#device = null
    this.#config = null
    this.#tapHoldProfileIds = []
    this.#status = null
    // Order matters: a parked next_topic() borrows the client, so free() must
    // wait for the link EOF to unwind the topic loop or wasm-bindgen throws.
    await connected?.link?.close()
    await topicLoop
    client?.free()
  }

  private async doInit(connected: ConnectedDevice): Promise<void> {
    session.connected = connected
    try {
      this.#connection = { phase: 'connecting', label: connected.label }

      const handshake = new AbortController()
      this.#handshake = handshake
      const { client, major, minor } = await connectClient(connected.link, {
        signal: handshake.signal,
        onWaiting: (waiting) => {
          if (!handshake.signal.aborted)
            this.#connection = { phase: waiting ? 'waiting' : 'connecting', label: connected.label }
        },
      })
      this.#handshake = undefined
      session.client = client
      session.onDeath = (cause) => {
        void this.handleDeath(client, cause, false)
      }
      session.topicLoop = this.startTopicLoop(client)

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

      const newDevice: KeyboardDevice = {
        capabilities,
        info,
        version: { major, minor },
        layout,
      }
      // Prefer the name the keyboard reports over the transport label: the
      // label is a descriptor string a transport may have fallen back past
      // (bare ids when the descriptor carried no product). Earlier phases keep
      // the transport label — there is no device info before the handshake.
      this.#connection = { phase: 'connected', label: info.product_name.trim() || connected.label }
      this.#device = newDevice
      this.#config = newConfig
      this.#tapHoldProfileIds = loadTapHoldProfileIds(newDevice)
      this.rememberTapHoldProfiles()
      this.#status = newStatus
      session.chain = Promise.resolve()
      session.topicsReady = true
    } catch (e) {
      if (session.connected === connected)
        await this.teardown({ phase: 'error', label: connected.label, cause: toKeyboardError(e) })
      throw e
    }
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

  /// Hard reset: drops the session and leaves no connection state behind.
  async resetStore(): Promise<void> {
    await this.teardown(null)
  }

  /// User-initiated close; keeps the label visible so the UI can offer a reconnect.
  async disconnect(): Promise<void> {
    await this.teardown(
      this.#connection ? { phase: 'disconnected', label: this.#connection.label } : null,
    )
  }

  private runMutation(m: Mutation): ResultAsync<void, KeyboardError> {
    if (this.isDemo) {
      this.#config = { ...this.#config!, ...m.update(this.#config!) }
      if (m.bindings) this.rememberTapHoldProfiles(m.bindings)
      return okAsync(undefined)
    }
    return enqueue(() => {
      const client = session.client
      const snapshot = this.#config
      if (!client || !snapshot) return notConnected<void>()
      this.#config = { ...snapshot, ...m.update(snapshot) }
      return ResultAsync.fromThrowable(() => m.call(client), toKeyboardError)()
        .andTee(() => {
          if (session.client === client && m.bindings) this.rememberTapHoldProfiles(m.bindings)
        })
        .orTee(() => {
          if (session.client === client) this.#config = snapshot
        })
    })
  }

  setKey(
    layer: number,
    row: number,
    col: number,
    action: KeyAction,
  ): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    const layerArr = this.#config.keymap[layer]
    if (!layerArr) return invalid(`layer ${layer} out of range`)
    const rowArr = layerArr[row]
    if (!rowArr) return invalid(`row ${row} out of range`)
    if (col < 0 || col >= rowArr.length) return invalid(`col ${col} out of range`)

    return this.runMutation({
      update: ({ keymap }) => {
        const rows = keymap[layer]!
        const cells = replaceAt(rows[row]!, col, action)
        return { keymap: replaceAt(keymap, layer, replaceAt(rows, row, cells)) }
      },
      bindings: [action],
      call: c => c.set_key(layer, row, col, action),
    })
  }

  /// Replace the whole keymap in one paged write instead of layers×rows×cols
  /// round trips. Shape must match the device geometry exactly.
  setKeymap(keymap: KeyAction[][][]): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return invalid('not connected')
    if (keymap.length !== caps.num_layers)
      return invalid(`keymap: ${keymap.length} layers, expected ${caps.num_layers}`)
    for (const [l, rows] of keymap.entries()) {
      if (rows.length !== caps.num_rows)
        return invalid(`keymap layer ${l}: ${rows.length} rows, expected ${caps.num_rows}`)
      for (const [r, row] of rows.entries()) {
        if (row.length !== caps.num_cols)
          return invalid(`keymap layer ${l} row ${r}: ${row.length} cols, expected ${caps.num_cols}`)
      }
    }
    // Layer-major, row-major — the order read_all_keymap returns.
    const flat = keymap.flat(2)

    return this.runMutation({
      update: () => ({ keymap }),
      bindings: flat,
      call: c => c.write_all_keymap(flat),
    })
  }

  setCombo(index: number, combo: Combo): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.combos.length) return invalid(`combo ${index} out of range`)

    return this.runMutation({
      update: ({ combos }) => ({ combos: replaceAt(combos, index, combo) }),
      bindings: [...combo.actions, combo.output],
      call: c => c.set_combo(index, combo),
    })
  }

  setMorse(index: number, morse: Morse): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.morses.length) return invalid(`morse ${index} out of range`)

    return this.runMutation({
      update: ({ morses }) => ({ morses: replaceAt(morses, index, morse) }),
      call: c => c.set_morse(index, morse),
    })
  }

  setFork(index: number, fork: Fork): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.forks.length) return invalid(`fork ${index} out of range`)

    return this.runMutation({
      update: ({ forks }) => ({ forks: replaceAt(forks, index, fork) }),
      bindings: [fork.trigger, fork.positive_output, fork.negative_output],
      call: c => c.set_fork(index, fork),
    })
  }

  setEncoder(encoder: number, layer: number, action: EncoderAction): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    const layers = this.#config.encoders[encoder]
    if (!layers) return invalid(`encoder ${encoder} out of range`)
    if (layer < 0 || layer >= layers.length) return invalid(`layer ${layer} out of range`)

    return this.runMutation({
      update: ({ encoders }) => ({
        encoders: replaceAt(encoders, encoder, replaceAt(encoders[encoder]!, layer, action)),
      }),
      bindings: [action.clockwise, action.counter_clockwise],
      call: c => c.set_encoder(encoder, layer, action),
    })
  }

  setDefaultLayer(layer: number): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return invalid('not connected')
    if (layer < 0 || layer >= caps.num_layers) return invalid(`layer ${layer} out of range`)

    return this.runMutation({
      update: () => ({ defaultLayer: layer }),
      call: c => c.set_default_layer(layer),
    })
  }

  setMacro(index: number, ops: MacroOp[]): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return invalid('not connected')
    if (!caps.macros_writable) return invalid('Macros are read-only on this keyboard')
    if (!Number.isInteger(index) || index < 0 || index >= caps.max_macros) return invalid('Macro index out of range')
    const error = validateMacro(ops)
    if (error) return invalid(error)
    if (macroBytes(this.#config.macros.map((m, i) => (i === index ? ops : m))) > caps.macro_space_size)
      return invalid(MACRO_MEMORY_FULL)
    return this.runMutation({
      update: ({ macros }) => ({ macros: replaceAt(macros, index, ops) }),
      call: c => c.write_macro(index, ops),
    })
  }

  setBehavior(behavior: BehaviorConfig): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')

    return this.runMutation({
      update: () => ({ behavior }),
      call: c => c.set_behavior(behavior),
    })
  }

  lock(): ResultAsync<void, KeyboardError> {
    return runCommand(async (c) => {
      await c.lock()
      const status = await c.get_lock_status()
      if (!this.#status) return
      this.#status.lockStatus = status
      // Matrix state is unlock-gated, so the cached bitmap is now unreadable.
      this.#status.matrixState = null
    })
  }

  /// One step of the unlock ceremony: the user holds `lockStatus.key_positions`
  /// while the host polls. Call until `locked` clears or `unlocking` lapses.
  unlockPoll(): ResultAsync<LockStatus, KeyboardError> {
    return runCommand(async (c) => {
      const status = await c.unlock_poll()
      if (this.#status) {
        this.#status.lockStatus = status
        if (!status.locked && !this.#status.matrixState)
          this.#status.matrixState = await c.get_matrix_state()
      }
      return status
    })
  }

  refreshMatrixState(): ResultAsync<MatrixState | null, KeyboardError> {
    return runCommand(async (c) => {
      if (!this.#status || this.#status.lockStatus.locked) return null
      const state = await c.get_matrix_state()
      this.#status.matrixState = state
      return state
    })
  }

  openMatrixTester() {
    const client: (RynkClient & MatrixCapture) | null = session.client
    let capture = client?.matrix_test?.bind(client)
    return (mode: MatrixTestMode): ResultAsync<{ pressed: MatrixState, tested: MatrixState | null } | null, KeyboardError> =>
      runCommand(async (c) => {
        if (c !== client || this.#status?.lockStatus.locked !== false) return null
        if (capture) {
          try {
            return await capture(mode)
          }
          catch (cause) {
            const error = toKeyboardError(cause)
            if (mode !== 'Start' || error.type !== 'rynk' || !['UnknownCmd', 'Unimplemented'].includes(error.code))
              throw cause
            capture = undefined
          }
        }
        if (mode === 'Stop') return null
        return { pressed: await c.get_matrix_state(), tested: null }
      })
  }

  previewImport(backup: KeyboardBackup): ResultAsync<string[], string> {
    const c = session.client
    const device = this.#device
    const config = this.#config
    if (!c || !device || !config) return errAsync('Connect a keyboard to restore this backup.')
    return ResultAsync.fromSafePromise(import('../../lib/restore')).andThen(({ prepareRestore }) =>
      prepareRestore(backup, device.layout, device.capabilities, config, ops => c.macro_size(ops)).map(plan => plan.notes),
    )
  }

  importConfig(backup: KeyboardBackup): ResultAsync<string[], KeyboardError> {
    return enqueue<string[]>(async () => {
      const c = session.client
      const caps = this.#device?.capabilities
      const current = this.#config
      if (!c || !caps || !current) return notConnected<string[]>()
      const [{ prepareRestore }, layout] = await Promise.all([import('../../lib/restore'), c.get_layout()])
      const plan = prepareRestore(backup, layout, caps, current, ops => c.macro_size(ops))
      if (plan.isErr()) return err({ type: 'invalid', cause: plan.error })
      const config = plan.value

      await c.set_behavior(config.behavior)
      await c.set_default_layer(config.defaultLayer)
      await c.write_all_keymap(config.keymap.flat(2))
      await c.write_all_combos(config.combos)
      await c.write_all_morses(config.morses)
      for (const [i, fork] of config.forks.entries()) await c.set_fork(i, fork)
      for (const [e, layers] of config.encoders.entries()) {
        for (const [l, action] of layers.entries()) await c.set_encoder(e, l, action)
      }
      for (const { index, ops } of config.macroWrites) await c.write_macro(index, ops)
      this.#config = await fetchConfig(c, caps)
      this.rememberTapHoldProfiles()
      return ok(config.notes)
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
    if (!caps.ble_enabled) return invalid('device has no BLE')
    if (!Number.isInteger(slot) || slot < 0 || (slot >= caps.num_ble_profiles && slot !== caps.dongle_profile))
      return invalid(`ble profile ${slot} out of range`)
    // Profile commands acknowledge queueing. ConnectionChange supplies the resulting state.
    return runCommand(c => call(c, slot))
  }

  reboot(): ResultAsync<void, KeyboardError> {
    return this.endSession(c => c.reboot())
  }

  bootloaderJump(): ResultAsync<void, KeyboardError> {
    return this.endSession(c => c.bootloader_jump())
  }

  /// A full wipe reboots the keyboard after erasing storage.
  storageReset(mode: StorageResetMode): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!caps) return notConnected<void>()
    if (mode === 'Full') return this.endSession(c => c.storage_reset(mode))
    return runCommand(async (c) => {
      await c.storage_reset(mode)
      this.#config = await fetchConfig(c, caps)
      this.rememberTapHoldProfiles()
    })
  }

  /// Restarting commands can drop the link before their reply arrives.
  private endSession(call: (c: RynkClient) => Promise<void>): ResultAsync<void, KeyboardError> {
    const label = this.#connection?.label ?? ''
    // Never rejects: a close() fault must not mask the command's own outcome.
    const close = () => ResultAsync.fromSafePromise(
      this.teardown({ phase: 'disconnected', label }).catch(() => {}),
    )
    return runCommand((client) => {
      session.endingClient = client
      return call(client)
    })
      .andThrough(close)
      .orElse((error) => {
        if (error.type === 'invalid' || (error.type === 'rynk' && error.code === 'Locked')) {
          session.endingClient = null
          return errAsync<void, KeyboardError>(error)
        }
        return close().andThen(() => errAsync<void, KeyboardError>(error))
      })
  }
}

export const keyboardStore = new KeyboardStoreClass()
