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
  PeripheralStatus,
  RynkClient,
  StorageResetMode,
} from '../../rynk'
import type { KeyboardError } from './errors'
import type { ConnectionState, KeyboardConfig, KeyboardDevice, KeyboardStatus } from './types'
import { err, errAsync, ok, okAsync, ResultAsync } from 'neverthrow'
import { match, P } from 'ts-pattern'
import { backupTargetError } from '../../lib/backup'
import { validateMacro } from '../../lib/macro-editor'
import { toast } from '../../lib/toast.svelte'
import { connectClient } from '../../rynk'
import { createDemoKeyboard } from './demo'
import { explainKeyboardError, toKeyboardError } from './errors'

const session = {
  client: null as RynkClient | null,
  connected: null as ConnectedDevice | null,
  chain: Promise.resolve() as Promise<void>,
  topicsReady: false,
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

interface Mutation<T> {
  push: () => T
  call: (c: RynkClient) => Promise<void>
  undo: (snapshot: T) => void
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
    const layers: EncoderAction[] = []
    for (let l = 0; l < caps.num_layers; l++) {
      layers.push(await client.get_encoder(e, l))
    }
    encoders.push(layers)
  }
  return encoders
}

async function fetchForks(client: RynkClient, caps: DeviceCapabilities): Promise<Fork[]> {
  const forks: Fork[] = []
  // max_forks is the table's build-time capacity; the live table can be
  // shorter, and the firmware answers a past-the-end read with Invalid.
  for (let i = 0; i < caps.max_forks; i++) {
    try {
      forks.push(await client.get_fork(i))
    }
    catch (e) {
      const err = toKeyboardError(e)
      if (err.type === 'rynk' && err.code === 'Invalid') break
      throw e
    }
  }
  return forks
}

/// Bytes of the keyboard's macro memory `macros` take; the slots share `macro_space_size`.
function macroBytes(macros: readonly MacroOp[][]): number {
  const client = session.client
  return client ? macros.reduce((sum, ops) => sum + client.macro_size(ops), 0) : 0
}

const MACRO_MEMORY_FULL = 'Not enough macro memory on this keyboard'

async function fetchMacros(client: RynkClient, caps: DeviceCapabilities): Promise<MacroOp[][]> {
  const macros: MacroOp[][] = []
  for (let index = 0; index < caps.max_macros; index++) macros.push(await client.read_macro(index))
  return macros
}

async function fetchConfig(client: RynkClient, caps: DeviceCapabilities): Promise<KeyboardConfig> {
  const behavior = await client.get_behavior()
  const defaultLayer = await client.get_default_layer()
  const keymap = await fetchKeymap(client, caps)
  const encoders = await fetchEncoders(client, caps)
  const combos = await client.read_all_combos()
  const morses = await client.read_all_morses()
  const forks = await fetchForks(client, caps)
  const macros = await fetchMacros(client, caps)
  return { behavior, combos, defaultLayer, encoders, forks, keymap, macros, morses }
}

async function fetchStatus(client: RynkClient, caps: DeviceCapabilities): Promise<KeyboardStatus> {
  const lockStatus = await client.get_lock_status()
  const batteryStatus = await client.get_battery_status()
  const currentLayer = await client.get_current_layer()
  const ledIndicator = await client.get_led_indicator()
  // GetMatrixState is unlock-gated upstream; asking while locked fails connect.
  const matrixState = lockStatus.locked ? null : await client.get_matrix_state()
  const sleepState = await client.get_sleep_state()
  const wpm = await client.get_wpm()
  const peripheralStatus: PeripheralStatus[] = []
  for (let i = 0; i < caps.num_split_peripherals; i++) {
    peripheralStatus.push(await client.get_peripheral_status(i))
  }
  return {
    batteryStatus,
    connectionStatus: await client.get_connection_status(),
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

/// A backup from another keyboard must not be half-written into this one, so
/// every table is checked against the live capabilities before the first write.
function validateConfigShape(config: KeyboardConfig, caps: DeviceCapabilities, current: KeyboardConfig): string | null {
  if (config.keymap.length !== caps.num_layers)
    return `keymap: ${config.keymap.length} layers, expected ${caps.num_layers}`
  for (const [l, rows] of config.keymap.entries()) {
    if (rows.length !== caps.num_rows)
      return `keymap layer ${l}: ${rows.length} rows, expected ${caps.num_rows}`
    for (const [r, row] of rows.entries()) {
      if (row.length !== caps.num_cols)
        return `keymap layer ${l} row ${r}: ${row.length} cols, expected ${caps.num_cols}`
    }
  }
  // Combo/morse/fork tables are sized by the live table, not by the caps
  // maxima: those report build-time capacity, and the firmware rejects a
  // write past the actual length.
  if (config.combos.length !== current.combos.length)
    return `combos: ${config.combos.length} slots, expected ${current.combos.length}`
  if (config.morses.length !== current.morses.length)
    return `morses: ${config.morses.length} slots, expected ${current.morses.length}`
  if (config.forks.length !== current.forks.length)
    return `forks: ${config.forks.length} slots, expected ${current.forks.length}`
  if (config.encoders.length !== caps.num_encoders)
    return `encoders: ${config.encoders.length}, expected ${caps.num_encoders}`
  if (config.encoders.some(layers => layers.length !== caps.num_layers))
    return `encoders: every encoder needs ${caps.num_layers} layers`
  if (config.macros.length !== caps.max_macros)
    return `macros: ${config.macros.length} slots, expected ${caps.max_macros}`
  for (const ops of config.macros) {
    const error = validateMacro(ops)
    if (error) return error
  }
  if (macroBytes(config.macros) > caps.macro_space_size) return MACRO_MEMORY_FULL
  if (!caps.macros_writable && JSON.stringify(config.macros) !== JSON.stringify(current.macros))
    return 'Macros are read-only on this keyboard'
  if (config.defaultLayer < 0 || config.defaultLayer >= caps.num_layers)
    return `default layer ${config.defaultLayer} out of range`
  return null
}

class KeyboardStoreClass {
  #connection = $state<ConnectionState | null>(null)
  #device = $state<KeyboardDevice | null>(null)
  #config = $state<KeyboardConfig | null>(null)
  #status = $state<KeyboardStatus | null>(null)

  get connection() { return this.#connection }
  get isDemo() { return this.#connection?.phase === 'demo' }
  get device() { return this.#device }
  get config() { return this.#config }
  get status() { return this.#status }
  /// Bytes the macros take of the keyboard's `macro_space_size`.
  get macroBytes() { return this.#config ? macroBytes(this.#config.macros) : 0 }

  private async startTopicLoop(client: RynkClient): Promise<void> {
    try {
      while (session.client === client) {
        const event = await client.next_topic()
        if (session.client !== client) break
        if (!session.topicsReady) continue
        match(event)
          .with({ LayerChange: P.select() }, (x) => { this.#status!.currentLayer = x })
          .with({ WpmUpdate: P.select() }, (x) => { this.#status!.wpm = x })
          .with({ ConnectionChange: P.select() }, (x) => { this.#status!.connectionStatus = x })
          .with({ SleepState: P.select() }, (x) => { this.#status!.sleepState = x })
          .with({ LedIndicatorChange: P.select() }, (x) => { this.#status!.ledIndicator = x })
          .with({ BatteryStatusChange: P.select() }, (x) => { this.#status!.batteryStatus = x })
          .exhaustive()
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
    if (session.client !== client) return
    // The one death the connect screen cannot report: the session was up and
    // ended on its own, so the user lands back there with no attempt of their
    // own to blame the failure on.
    const help = explainKeyboardError(cause)
    toast.error(help.title, help.hint)
    await this.teardown({ phase: 'error', label: this.#connection?.label ?? '', cause }, fromTopicLoop)
  }

  private async teardown(next: ConnectionState | null, fromTopicLoop = false): Promise<void> {
    const connected = session.connected
    const client = session.client
    const topicLoop = fromTopicLoop ? null : session.topicLoop
    session.connected = null
    session.client = null
    session.topicLoop = null
    session.chain = Promise.resolve()
    session.topicsReady = false
    session.onDeath = null
    this.#connection = next
    this.#device = null
    this.#config = null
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

      const { client } = await connectClient(connected.link)
      session.client = client
      session.onDeath = (cause) => {
        void this.handleDeath(client, cause, false)
      }
      session.topicLoop = this.startTopicLoop(client)

      const version = await client.get_version()
      const info = await client.get_device_info()
      const capabilities = await client.get_capabilities()
      const layout = await client.get_layout()
      const newConfig = await fetchConfig(client, capabilities)
      const newStatus = await fetchStatus(client, capabilities)

      const newDevice: KeyboardDevice = {
        capabilities,
        info,
        version,
        layout,
      }
      // Prefer the name the keyboard reports over the transport label: the
      // label is a descriptor string a transport may have fallen back past
      // (bare ids when the descriptor carried no product). Earlier phases keep
      // the transport label — there is no device info before the handshake.
      this.#connection = { phase: 'connected', label: info.product_name.trim() || connected.label }
      this.#device = newDevice
      this.#config = newConfig
      this.#status = newStatus
      session.chain = Promise.resolve()
      session.topicsReady = true
    } catch (e) {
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

  private runMutation<T>(m: Mutation<T>): ResultAsync<void, KeyboardError> {
    if (this.isDemo) {
      m.push()
      return okAsync(undefined)
    }
    return enqueue(() => {
      const client = session.client
      if (!client) return notConnected<void>()
      const snapshot = m.push()
      return ResultAsync.fromThrowable(() => m.call(client), toKeyboardError)()
        .orTee(() => m.undo(snapshot))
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
      push: () => {
        const snapshot = this.#config!.keymap[layer]![row]![col]!
        this.#config!.keymap[layer]![row]![col] = action
        return snapshot
      },
      call: c => c.set_key(layer, row, col, action),
      undo: (snapshot) => { if (this.#config) this.#config.keymap[layer]![row]![col] = snapshot },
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
    const flat = keymap.flat().flat()

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.keymap
        this.#config!.keymap = keymap
        return snapshot
      },
      call: c => c.write_all_keymap(flat),
      undo: (snapshot) => { if (this.#config) this.#config.keymap = snapshot },
    })
  }

  setCombo(index: number, combo: Combo): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.combos.length) return invalid(`combo ${index} out of range`)

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.combos[index]!
        this.#config!.combos[index] = combo
        return snapshot
      },
      call: c => c.set_combo(index, combo),
      undo: (snapshot) => { if (this.#config) this.#config.combos[index] = snapshot },
    })
  }

  setMorse(index: number, morse: Morse): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.morses.length) return invalid(`morse ${index} out of range`)

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.morses[index]!
        this.#config!.morses[index] = morse
        return snapshot
      },
      call: c => c.set_morse(index, morse),
      undo: (snapshot) => { if (this.#config) this.#config.morses[index] = snapshot },
    })
  }

  setFork(index: number, fork: Fork): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    if (index < 0 || index >= this.#config.forks.length) return invalid(`fork ${index} out of range`)

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.forks[index]!
        this.#config!.forks[index] = fork
        return snapshot
      },
      call: c => c.set_fork(index, fork),
      undo: (snapshot) => { if (this.#config) this.#config.forks[index] = snapshot },
    })
  }

  setEncoder(encoder: number, layer: number, action: EncoderAction): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')
    const layers = this.#config.encoders[encoder]
    if (!layers) return invalid(`encoder ${encoder} out of range`)
    if (layer < 0 || layer >= layers.length) return invalid(`layer ${layer} out of range`)

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.encoders[encoder]![layer]!
        this.#config!.encoders[encoder]![layer] = action
        return snapshot
      },
      call: c => c.set_encoder(encoder, layer, action),
      undo: (snapshot) => { if (this.#config) this.#config.encoders[encoder]![layer] = snapshot },
    })
  }

  setDefaultLayer(layer: number): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!this.#config || !caps) return invalid('not connected')
    if (layer < 0 || layer >= caps.num_layers) return invalid(`layer ${layer} out of range`)

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.defaultLayer
        this.#config!.defaultLayer = layer
        return snapshot
      },
      call: c => c.set_default_layer(layer),
      undo: (snapshot) => { if (this.#config) this.#config.defaultLayer = snapshot },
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
      push: () => {
        const snapshot = this.#config!.macros[index]!
        this.#config!.macros[index] = ops
        return snapshot
      },
      call: c => c.write_macro(index, ops),
      undo: (snapshot) => { if (this.#config) this.#config.macros[index] = snapshot },
    })
  }

  setBehavior(behavior: BehaviorConfig): ResultAsync<void, KeyboardError> {
    if (!this.#config) return invalid('not connected')

    return this.runMutation({
      push: () => {
        const snapshot = this.#config!.behavior
        this.#config!.behavior = behavior
        return snapshot
      },
      call: c => c.set_behavior(behavior),
      undo: (snapshot) => { if (this.#config) this.#config.behavior = snapshot },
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

  /// Matrix state has no topic: the tester polls this while visible. Gated on
  /// the cached lock status so a locked device is never asked (it would reject).
  refreshMatrixState(): ResultAsync<MatrixState | null, KeyboardError> {
    return runCommand(async (c) => {
      if (!this.#status || this.#status.lockStatus.locked) return null
      const state = await c.get_matrix_state()
      this.#status.matrixState = state
      return state
    })
  }

  importConfig({ device: source, config }: KeyboardBackup): ResultAsync<void, KeyboardError> {
    return enqueue<void>(async () => {
      const c = session.client
      const caps = this.#device?.capabilities
      const current = this.#config
      if (!c || !caps || !current) return notConnected<void>()
      const info = await c.get_device_info()
      const layout = await c.get_layout()
      const error = backupTargetError(source, { info, layout }) ?? validateConfigShape(config, caps, current)
      if (error) return invalid(error)

      await c.set_behavior(config.behavior)
      await c.set_default_layer(config.defaultLayer)
      await c.write_all_keymap(config.keymap.flat().flat())
      await c.write_all_combos(config.combos)
      await c.write_all_morses(config.morses)
      for (const [i, fork] of config.forks.entries()) await c.set_fork(i, fork)
      for (const [e, layers] of config.encoders.entries()) {
        for (const [l, action] of layers.entries()) await c.set_encoder(e, l, action)
      }
      if (caps.macros_writable) {
        // The slots share one memory: shrink before growing, so no write overflows it midway.
        const growth = config.macros.map((ops, index) => ({
          index,
          ops,
          by: c.macro_size(ops) - c.macro_size(current.macros[index] ?? []),
        }))
        for (const { index, ops } of growth.sort((a, b) => a.by - b.by)) await c.write_macro(index, ops)
      }
      this.#config = await fetchConfig(c, caps)
      return ok(undefined)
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

  /// Firmware only implements `Full`; `LayoutOnly` comes back `Unimplemented`.
  /// The refetch shares this chain slot so nothing reads the wiped config.
  storageReset(mode: StorageResetMode): ResultAsync<void, KeyboardError> {
    const caps = this.#device?.capabilities
    if (!caps) return notConnected<void>()
    return runCommand(async (c) => {
      await c.storage_reset(mode)
      this.#config = await fetchConfig(c, caps)
    })
  }

  /// Reboot and bootloader jump are fire-and-forget upstream — the device resets
  /// before it can reply, so the ack may never land. The session is gone either
  /// way, so the teardown runs on both outcomes and is awaited before we settle:
  /// a caller that reconnects immediately must not race a half-closed link.
  private endSession(call: (c: RynkClient) => Promise<void>): ResultAsync<void, KeyboardError> {
    const label = this.#connection?.label ?? ''
    // Never rejects: a close() fault must not mask the command's own outcome.
    const close = () => ResultAsync.fromSafePromise(
      this.teardown({ phase: 'disconnected', label }).catch(() => {}),
    )
    return runCommand(call)
      .andThrough(close)
      // `invalid` is the not-connected guard: the command never reached the
      // device, so leave whatever phase the death path already recorded.
      .orElse(e => (e.type === 'invalid'
        ? errAsync<void, KeyboardError>(e)
        : close().andThen(() => errAsync<void, KeyboardError>(e))))
  }
}

export const keyboardStore = new KeyboardStoreClass()
