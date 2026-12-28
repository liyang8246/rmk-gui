import type { BatteryStatus, Combo, ConnectedDevice, ConnectionStatus, DeviceCapabilities, EncoderAction, Fork, KeyAction, LayoutInfo, MacroOp, Morse, RynkClient, StorageResetMode, TopicEvent } from '../../rynk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackup } from '../../lib/backup'
import { describeKeyboardError } from './errors'
import { emptyFork, emptyMorse } from './slots'

const connectClient = vi.hoisted(() => vi.fn())
vi.mock('../../rynk', () => ({ connectClient }))

const { keyboardStore } = await import('./keyboard.svelte')

const CAPS: DeviceCapabilities = {
  num_layers: 1,
  num_rows: 1,
  num_cols: 2,
  num_encoders: 0,
  max_combos: 0,
  max_combo_keys: 4,
  max_macros: 0,
  macro_space_size: 256,
  macros_writable: true,
  max_morses: 0,
  max_patterns_per_key: 4,
  max_forks: 0,
  storage_enabled: true,
  lighting_enabled: false,
  is_split: false,
  num_split_peripherals: 0,
  ble_enabled: false,
  num_ble_profiles: 0,
  max_connections: 0,
  dongle_profile: undefined,
  max_payload_size: 64,
  max_bulk_keys: 16,
  max_bulk_items: 4,
  bulk_transfer_supported: true,
}

const BLE_CAPS: DeviceCapabilities = { ...CAPS, ble_enabled: true, num_ble_profiles: 3, max_connections: 2 }

/// Every optional table present, for the morse/fork/encoder mutations.
const FULL_CAPS: DeviceCapabilities = { ...CAPS, max_morses: 2, max_forks: 1, num_encoders: 1 }

function rejection(name: string, message: string): Error {
  const e = new Error(message)
  e.name = name
  return e
}

/// Stands in for the wasm RynkClient. Only the methods the store actually
/// reaches are implemented; the cast keeps the other ~40 off the fake.
class FakeClient {
  max_in_flight: number | undefined = 4
  caps: DeviceCapabilities = CAPS
  /// Deliberately unlike the transport label, so tests show which one the
  /// connection state picks up.
  productName = 'Fake60'
  serialNumber = 'x'
  layout: LayoutInfo = {
    default_variant: 0,
    variants: [{
      name: 'Standard',
      keys: [0, 1].map(col => ({
        row: 0,
        col,
        rect: { x: col + 0.5, y: 0.5, w: 1, h: 1 },
        r: 0,
        rect2: undefined,
        pivot: undefined,
      })),
      encoders: [],
    }],
  }

  keymap: KeyAction[] = ['No', 'No']
  locked = false
  freed = false
  /// Every client call in order — proves the store serializes the chain.
  calls: string[] = []
  /// Queued failure for the next set_key, so tests can force a rollback.
  failSetKey: Error | null = null
  /// Same, for set_morse.
  failSetMorse: Error | null = null
  combos: Combo[] = []
  morses: Morse[] = []
  forks: Fork[] = []
  encoders: EncoderAction[] = []
  macros: MacroOp[][] = []
  failSetMacro: Error | null = null
  read_macro(index: number) { return this.log(`read_macro ${index}`, this.macros[index] ?? []) }
  /// A byte an op plus one for the slot: enough to model the shared memory.
  macro_size(ops: MacroOp[]) { return ops.length + 1 }
  async write_macro(index: number, ops: MacroOp[]) {
    this.calls.push(`write_macro ${index}`)
    if (this.failSetMacro) throw this.failSetMacro
    const macros = this.macros.map((m, i) => (i === index ? ops : m))
    if (macros.reduce((sum, m) => sum + this.macro_size(m), 0) > this.caps.macro_space_size)
      throw rejection('Rejected', 'device rejected Invalid')
    this.macros = macros
  }

  defaultLayer = 0
  matrixReads = 0
  connectionStatus: ConnectionStatus = { usb: 'Configured', ble: [], selected: 0, preferred: 'Usb' }
  battery: BatteryStatus = 'Unavailable'
  pushTopic?: (event: TopicEvent) => void
  /// Queued failure for the next session-ending command (reboot et al).
  failEndSession: Error | null = null
  private killTopic: ((e: Error) => void) | null = null

  private log<T>(name: string, value: T): Promise<T> {
    this.calls.push(name)
    return Promise.resolve(value)
  }

  get_version() { return this.log('get_version', { major: 1, minor: 0 }) }
  get_device_info() {
    return this.log('get_device_info', {
      rmk_version: { major: 0, minor: 1, patch: 0 },
      vendor_id: 1,
      product_id: 2,
      manufacturer: 'test',
      product_name: this.productName,
      serial_number: this.serialNumber,
    })
  }

  get_capabilities() { return this.log('get_capabilities', this.caps) }
  get_layout() { return this.log('get_layout', this.layout) }
  get_behavior() { return this.log('get_behavior', {}) }
  get_default_layer() { return this.log('get_default_layer', this.defaultLayer) }
  read_all_keymap() { return this.log('read_all_keymap', [...this.keymap]) }
  read_all_combos() { return this.log('read_all_combos', structuredClone(this.combos)) }
  read_all_morses() { return this.log('read_all_morses', this.morses.map(m => structuredClone(m))) }
  get_fork(i: number) {
    // Mirrors the firmware: the fork table answers past-the-end with Invalid.
    if (i >= this.forks.length) {
      this.calls.push(`get_fork:${i}`)
      return Promise.reject(rejection('Rejected', 'device rejected Invalid'))
    }
    return this.log(`get_fork:${i}`, structuredClone(this.forks[i]!))
  }

  get_encoder(e: number, l: number) { return this.log(`get_encoder:${e},${l}`, structuredClone(this.encoders[e * this.caps.num_layers + l]!)) }
  get_lock_status() {
    return this.log('get_lock_status', {
      locked: this.locked,
      unlocking: false,
      remaining_keys: 0,
      key_positions: [],
    })
  }

  get_battery_status() { return this.log('get_battery_status', this.battery) }
  get_connection_status() { return this.log('get_connection_status', structuredClone(this.connectionStatus)) }
  get_current_layer() { return this.log('get_current_layer', 0) }
  get_led_indicator() {
    return this.log('get_led_indicator', {
      num_lock: false,
      caps_lock: false,
      scroll_lock: false,
      compose: false,
      kana: false,
    })
  }

  get_matrix_state() {
    this.matrixReads++
    // Mirrors the firmware: GetMatrixState is an unlock-gated command.
    if (this.locked) return Promise.reject(rejection('Rejected', 'device rejected Locked'))
    return this.log('get_matrix_state', { pressed_bitmap: [0] })
  }

  get_sleep_state() { return this.log('get_sleep_state', false) }
  get_wpm() { return this.log('get_wpm', 0) }

  async set_key(layer: number, row: number, col: number, action: KeyAction) {
    this.calls.push(`set_key:${layer},${row},${col}`)
    // Yield so a second queued call would interleave here if unserialized.
    await Promise.resolve()
    const fail = this.failSetKey
    this.failSetKey = null
    if (fail) throw fail
    this.keymap[row * CAPS.num_cols + col] = action
  }

  async set_combo(i: number, config: Combo) {
    this.calls.push(`set_combo:${i}`)
    this.combos[i] = config
  }

  async set_morse(i: number, config: Morse) {
    this.calls.push(`set_morse:${i}`)
    const fail = this.failSetMorse
    this.failSetMorse = null
    if (fail) throw fail
    this.morses[i] = config
  }

  async set_fork(i: number, config: Fork) {
    this.calls.push(`set_fork:${i}`)
    this.forks[i] = config
  }

  async set_encoder(e: number, l: number, action: EncoderAction) {
    this.calls.push(`set_encoder:${e}`)
    this.encoders[e * this.caps.num_layers + l] = action
  }

  async set_default_layer(l: number) {
    this.calls.push(`set_default_layer:${l}`)
    this.defaultLayer = l
  }

  async set_behavior() { this.calls.push('set_behavior') }

  async write_all_keymap(actions: KeyAction[]) {
    this.calls.push('write_all_keymap')
    this.keymap = actions
  }

  async write_all_combos(configs: Combo[]) {
    this.calls.push('write_all_combos')
    this.combos.splice(0, configs.length, ...configs)
  }

  async write_all_morses(configs: Morse[]) {
    this.calls.push('write_all_morses')
    this.morses.splice(0, configs.length, ...configs)
  }

  async lock() {
    this.calls.push('lock')
    this.locked = true
  }

  /// The real ceremony needs the user holding keys; unlock on the first poll.
  async unlock_poll() {
    this.calls.push('unlock_poll')
    this.locked = false
    return { locked: false, unlocking: false, remaining_keys: 0, key_positions: [] }
  }

  async switch_ble_profile(slot: number) {
    this.calls.push(`switch_ble_profile:${slot}`)
  }

  async clear_ble_profile(slot: number) {
    this.calls.push(`clear_ble_profile:${slot}`)
  }

  async disconnect_ble_profile(slot: number) {
    this.calls.push(`disconnect_ble_profile:${slot}`)
  }

  async storage_reset(mode: StorageResetMode) {
    this.calls.push(`storage_reset:${mode}`)
    if (this.locked) throw rejection('Rejected', 'device rejected Locked')
    if (mode === 'LayoutOnly') throw rejection('Rejected', 'device rejected Unimplemented')
    this.keymap = ['No', 'No']
  }

  reboot() { return this.endSession('reboot') }
  bootloader_jump() { return this.endSession('bootloader_jump') }

  /// The real device resets before it can ack, so tests queue the failure that
  /// stands in for that — the store must still drop the session.
  private async endSession(name: string) {
    this.calls.push(name)
    const fail = this.failEndSession
    this.failEndSession = null
    if (fail) throw fail
  }

  next_topic(): Promise<TopicEvent> {
    return new Promise((resolve, reject) => {
      this.pushTopic = resolve
      this.killTopic = reject
    })
  }

  /// Mirrors real link death: a parked next_topic() rejects on EOF.
  die() { this.killTopic?.(rejection('Disconnected', 'link closed')) }
  free() { this.freed = true }
}

function connect(client: FakeClient): ConnectedDevice {
  const link = {
    label: 'fake',
    send: async () => {},
    recv: async () => new Uint8Array(0),
    close: async () => { client.die() },
  }
  connectClient.mockResolvedValue({ client: client as unknown as RynkClient, major: 1, minor: 0 })
  return { link, label: 'fake' } as unknown as ConnectedDevice
}

async function connected(client = new FakeClient()): Promise<FakeClient> {
  const result = await keyboardStore.initStore(connect(client))
  expect(result.isOk()).toBe(true)
  return client
}

beforeEach(async () => {
  await keyboardStore.resetStore()
  connectClient.mockReset()
})

describe('known Tap & Hold profiles', () => {
  const custom: KeyAction = { TapHold: [{ Key: { Hid: 'A' } }, { Key: { Hid: 'LShift' } }, 0] }

  beforeEach(() => {
    const storage = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value) },
      },
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('can reselect a profile after the last reference is replaced and the device reconnects', async () => {
    const client = Object.assign(new FakeClient(), { keymap: [custom, 'No'] satisfies KeyAction[] })
    await connected(client)
    expect((await keyboardStore.setKey(0, 0, 0, 'No')).isOk()).toBe(true)
    expect(keyboardStore.tapHoldProfileIds).toEqual([0])

    await keyboardStore.resetStore()
    await connected(client)
    expect(keyboardStore.tapHoldProfileIds).toEqual([0])

    await keyboardStore.resetStore()
    await connected(Object.assign(new FakeClient(), { serialNumber: 'other' }))
    expect(keyboardStore.tapHoldProfileIds).toEqual([])
  })

  it('collects newly referenced profiles from every binding type', async () => {
    const client = new FakeClient()
    client.caps = { ...FULL_CAPS, max_combos: 1 }
    client.combos = [{ actions: [], output: 'No', layer: undefined }]
    client.encoders = [{ clockwise: 'No', counter_clockwise: 'No' }]
    client.forks = [emptyFork()]
    await connected(client)
    const key = (id: number): KeyAction => ({ TapHold: ['No', 'No', id] })
    await keyboardStore.setCombo(0, { actions: [key(3)], output: key(5), layer: undefined })
    await keyboardStore.setFork(0, { ...emptyFork(), trigger: key(2), negative_output: key(6), positive_output: key(4) })
    await keyboardStore.setEncoder(0, 0, { clockwise: key(7), counter_clockwise: key(0) })
    await keyboardStore.setKeymap([[[key(1), key(255)]]])
    expect(keyboardStore.tapHoldProfileIds).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })

  it('keeps newly written profile IDs and ignores rejected writes', async () => {
    const client = await connected()
    client.failSetKey = rejection('Rejected', 'device rejected Invalid')
    expect((await keyboardStore.setKey(0, 0, 0, custom)).isErr()).toBe(true)
    expect(keyboardStore.tapHoldProfileIds).toEqual([])

    expect((await keyboardStore.setKey(0, 0, 0, custom)).isOk()).toBe(true)
    expect((await keyboardStore.setKey(0, 0, 0, 'No')).isOk()).toBe(true)
    expect(keyboardStore.tapHoldProfileIds).toEqual([0])
  })
})

describe('demo keyboard', () => {
  it('maps the Sweep’s 34 switches to distinct matrix cells on both layers', () => {
    keyboardStore.startDemo()
    const { capabilities, layout } = keyboardStore.device!
    const switches = layout.variants[0]!.keys
    expect(capabilities).toMatchObject({ is_split: true, num_rows: 8, num_cols: 5 })
    expect(switches).toHaveLength(34)
    expect(new Set(switches.map(k => k.row * capabilities.num_cols + k.col)).size).toBe(34)
    expect(switches.filter(k => k.r !== 0).map(k => [k.row, k.col, k.r])).toEqual([
      [3, 0, 15],
      [3, 1, 30],
      [7, 0, -30],
      [7, 1, -15],
    ])
    for (const layer of keyboardStore.config!.keymap) {
      for (const { row, col } of switches) {
        expect(layer[row]?.[col]).toBeDefined()
        expect(layer[row]![col]).not.toBe('No')
      }
      expect(layer[3]!.slice(2)).toEqual(['No', 'No', 'No'])
      expect(layer[7]!.slice(2)).toEqual(['No', 'No', 'No'])
    }
  })

  it('keeps edits on their own layer and starts fresh on re-entry', async () => {
    keyboardStore.startDemo()
    const original = keyboardStore.config!.keymap[0]![0]![0]
    const otherLayer = keyboardStore.config!.keymap[1]![0]![0]
    expect(original).not.toEqual(otherLayer)

    expect((await keyboardStore.setKey(0, 0, 0, 'No')).isOk()).toBe(true)
    expect((await keyboardStore.setDefaultLayer(1)).isOk()).toBe(true)
    expect(keyboardStore.config!.keymap[0]![0]![0]).toBe('No')
    expect(keyboardStore.config!.keymap[1]![0]![0]).toEqual(otherLayer)
    expect(connectClient).not.toHaveBeenCalled()

    await keyboardStore.disconnect()
    expect(keyboardStore.config).toBeNull()
    keyboardStore.startDemo()
    expect(keyboardStore.config!.keymap[0]![0]![0]).toEqual(original)
    expect(keyboardStore.config!.defaultLayer).toBe(0)
  })

  it('opens a device with its own keymap after the demo', async () => {
    keyboardStore.startDemo()
    await keyboardStore.setKey(0, 0, 0, 'Transparent')
    await keyboardStore.disconnect()
    const device = await connected()
    keyboardStore.startDemo()
    expect(keyboardStore.isDemo).toBe(false)
    expect(keyboardStore.config!.keymap).toEqual([[['No', 'No']]])
    expect(device.calls.some(call => call.startsWith('set_key:'))).toBe(false)
    await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(device.keymap).toEqual(['No', 'Transparent'])
  })
})

describe('connect', () => {
  it.each([4, 2, undefined])('fills the first read window with independent configuration fields (%s)', async (window) => {
    const client = new FakeClient()
    client.max_in_flight = window
    const info = client.get_device_info.bind(client)
    let first: string[] = []
    client.get_device_info = async () => {
      const result = await info()
      first = client.calls.slice(client.calls.indexOf('get_device_info'))
      return result
    }
    await connected(client)

    const fields = ['get_device_info', 'get_layout', 'get_behavior', 'get_default_layer']
    expect(first).toEqual(fields.slice(0, window ?? 1))
    for (const field of fields) expect(client.calls.filter(call => call === field)).toHaveLength(1)
    expect(keyboardStore.config?.defaultLayer).toBe(client.defaultLayer)
  })

  it.each([4, undefined])('respects the read window for device info and layout (%s)', async (window) => {
    const client = new FakeClient()
    client.max_in_flight = window
    const getInfo = client.get_device_info.bind(client)
    let pending = false
    let attempts = 0
    client.get_device_info = async () => {
      pending = true
      const info = await getInfo()
      pending = false
      return info
    }
    client.get_layout = async () => {
      attempts++
      if (pending) throw rejection('Rejected', 'device rejected Busy')
      return client.layout
    }

    await connected(client)
    expect(attempts).toBe(window ? 2 : 1)
    expect(client.calls.filter(c => c === 'get_device_info')).toHaveLength(1)
    expect(keyboardStore.device?.layout).toEqual(client.layout)
  })

  it.each([4, 1, undefined])('reads combo and morse tables together only with a read window (%s)', async (window) => {
    const client = new FakeClient()
    client.max_in_flight = window
    client.caps = { ...CAPS, max_combos: 1, max_morses: 1 }
    client.combos = [{ actions: [], output: 'No', layer: undefined }]
    client.morses = [emptyMorse()]
    const readCombos = client.read_all_combos.bind(client)
    const readMorses = client.read_all_morses.bind(client)
    let pending = false
    const attempts: boolean[] = []
    client.read_all_combos = async () => {
      pending = true
      const result = await readCombos()
      pending = false
      return result
    }
    client.read_all_morses = async () => {
      attempts.push(pending)
      if (pending) throw rejection('Rejected', 'device rejected Busy')
      return readMorses()
    }

    await connected(client)
    expect(attempts).toEqual(window === 4 ? [true, false] : [false])
    expect(client.calls.filter(call => call === 'read_all_combos')).toHaveLength(1)
    expect(keyboardStore.config?.combos).toEqual(client.combos)
    expect(keyboardStore.config?.morses).toEqual(client.morses)
  })

  it('uses the probed version and reads at most four macro slots at once, in slot order', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 9 }
    let active = 0
    let peak = 0
    client.read_macro = async (i) => {
      peak = Math.max(peak, ++active)
      await new Promise(resolve => setTimeout(resolve, i % 2 ? 1 : 6))
      active--
      return [{ Char: 65 + i }]
    }
    await connected(client)
    expect(client.calls).not.toContain('get_version')
    expect(keyboardStore.device?.version).toEqual({ major: 1, minor: 0 })
    expect(peak).toBe(4)
    expect(keyboardStore.config?.macros).toEqual(Array.from({ length: 9 }, (_, i) => [{ Char: 65 + i }]))
  })

  it('reads serially with older WASM clients', async () => {
    const client = new FakeClient()
    client.max_in_flight = undefined
    client.caps = { ...CAPS, max_macros: 5 }
    let active = 0
    client.read_macro = async () => {
      expect(++active).toBe(1)
      await Promise.resolve()
      active--
      return []
    }
    await connected(client)
    expect(keyboardStore.config?.macros).toHaveLength(5)
  })

  it('retries only a squeezed reply after the other reads finish', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 4 }
    const reads: number[] = []
    let completed = 0
    client.read_macro = async (i) => {
      reads.push(i)
      if (i === 0 && completed !== 3) throw rejection('Rejected', 'device rejected Busy')
      await Promise.resolve()
      completed++
      return [{ Char: i + 65 }]
    }
    await connected(client)
    expect(reads).toEqual([0, 1, 2, 3, 0])
    expect(keyboardStore.config?.macros[0]).toEqual([{ Char: 65 }])
  })

  it('settles pending reads before freeing a client when one slot fails', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 9 }
    const completed: number[] = []
    client.read_macro = async (i) => {
      if (i === 1) throw rejection('Rejected', 'device rejected Invalid')
      await new Promise(resolve => setTimeout(resolve, 3))
      if (!client.freed) completed.push(i)
      return []
    }
    expect((await keyboardStore.initStore(connect(client))).isErr()).toBe(true)
    expect(completed).toEqual([0, 2, 3])
    expect(client.freed).toBe(true)
    expect(keyboardStore.config).toBeNull()
  })

  it('populates device, config and status', async () => {
    const client = await connected()
    expect(keyboardStore.connection).toMatchObject({ phase: 'connected' })
    expect(keyboardStore.device?.capabilities.num_cols).toBe(2)
    expect(keyboardStore.config?.keymap).toEqual([[['No', 'No']]])
    expect(keyboardStore.status?.matrixState).toEqual({ pressed_bitmap: [0] })
    expect(client.freed).toBe(false)
  })

  it('reads a wired keyboard’s battery during connection', async () => {
    const client = new FakeClient()
    client.battery = { Available: { charge_state: 'Charging', level: 42 } }
    await connected(client)
    expect(keyboardStore.status?.batteryStatus).toEqual(client.battery)
  })

  it('labels the session with the reported product name', async () => {
    // A transport label can be a bare-id fallback when the descriptor carried
    // no product string, so the name the device reports is what the UI shows.
    await connected()
    expect(keyboardStore.connection).toEqual({ phase: 'connected', label: 'Fake60' })
  })

  it('falls back to the transport label when the device reports no name', async () => {
    const client = new FakeClient()
    client.productName = '   '
    await connected(client)
    expect(keyboardStore.connection).toEqual({ phase: 'connected', label: 'fake' })
  })

  it('keeps the transport label while connecting and on a failed handshake', async () => {
    // There is no device info before the handshake lands. connect() arms the
    // resolved mock, so the rejection has to be installed after it.
    const device = connect(new FakeClient())
    connectClient.mockRejectedValue(rejection('Rejected', 'device rejected Busy'))
    expect((await keyboardStore.initStore(device)).isErr()).toBe(true)
    expect(keyboardStore.connection).toMatchObject({ phase: 'error', label: 'fake' })
  })

  it('connects a locked device without reading the gated matrix state', async () => {
    const client = new FakeClient()
    client.locked = true
    await connected(client)
    expect(keyboardStore.connection?.phase).toBe('connected')
    expect(keyboardStore.status?.lockStatus.locked).toBe(true)
    expect(keyboardStore.status?.matrixState).toBeNull()
    expect(client.matrixReads).toBe(0)
  })

  it('cancels a waiting receiver without treating disconnect as an error', async () => {
    const device = connect(new FakeClient())
    const close = vi.spyOn(device.link, 'close')
    connectClient.mockImplementationOnce((_link, { signal, onWaiting }) => {
      onWaiting(true)
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    })
    const result = keyboardStore.initStore(device)
    expect(keyboardStore.connection).toMatchObject({ phase: 'waiting', label: 'fake' })
    await keyboardStore.disconnect()
    expect((await result).isErr()).toBe(true)
    expect(keyboardStore.connection?.phase).toBe('disconnected')
    expect(close).toHaveBeenCalledOnce()
    await connected()
    expect(keyboardStore.connection?.phase).toBe('connected')
  })

  it('reports a failed handshake as an error phase', async () => {
    connectClient.mockRejectedValue(rejection('Rejected', 'device rejected Busy'))
    const result = await keyboardStore.initStore(
      { link: { label: 'x', send: async () => {}, recv: async () => new Uint8Array(0), close: async () => {} } } as unknown as ConnectedDevice,
    )
    expect(result.isErr()).toBe(true)
    expect(keyboardStore.connection).toMatchObject({
      phase: 'error',
      cause: { type: 'rynk', code: 'Busy' },
    })
    expect(keyboardStore.config).toBeNull()
  })
})

describe('mutations', () => {
  it('preserves the previous snapshot and shares untouched rows when editing a key', async () => {
    keyboardStore.startDemo()
    const before = keyboardStore.config!
    const initial = before.keymap[0]![0]![0]
    await keyboardStore.setKey(0, 0, 0, 'No')
    const after = keyboardStore.config!
    expect(before.keymap[0]![0]![0]).toBe(initial)
    expect(after.keymap[0]![0]![0]).toBe('No')
    expect(after.keymap[0]![1]).toBe(before.keymap[0]![1])
    expect(after.keymap[1]).toBe(before.keymap[1])
    expect(after.combos).toBe(before.combos)
  })

  it('keeps the first edit when a queued second edit rolls back', async () => {
    const client = await connected()
    const send = client.set_key.bind(client)
    client.set_key = async (l, r, c, action) => {
      if (c === 1) throw rejection('Rejected', 'device rejected Locked')
      await send(l, r, c, action)
    }
    const first = keyboardStore.setKey(0, 0, 0, 'Transparent')
    const second = keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect((await first).isOk()).toBe(true)
    expect((await second).isErr()).toBe(true)
    expect(keyboardStore.config?.keymap).toEqual([[['Transparent', 'No']]])
  })

  it('applies optimistically and keeps the value on success', async () => {
    await connected()
    const result = await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config?.keymap[0]![0]![1]).toBe('Transparent')
  })

  it('rolls back and surfaces the rynk code on rejection', async () => {
    const client = await connected()
    client.failSetKey = rejection('Rejected', 'device rejected Locked')
    const result = await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Locked' })
    expect(keyboardStore.config?.keymap[0]![0]![1]).toBe('No')
  })

  it('rejects out-of-range coordinates without touching the device', async () => {
    const client = await connected()
    const before = client.calls.length
    const result = await keyboardStore.setKey(0, 0, 9, 'Transparent')
    expect(result._unsafeUnwrapErr().type).toBe('invalid')
    expect(client.calls).toHaveLength(before)
  })

  it('serializes concurrent writes instead of interleaving them', async () => {
    const client = await connected()
    client.calls.length = 0
    await Promise.all([
      keyboardStore.setKey(0, 0, 0, 'Transparent'),
      keyboardStore.setKey(0, 0, 1, 'Transparent'),
    ])
    expect(client.calls).toEqual(['set_key:0,0,0', 'set_key:0,0,1'])
  })

  it('validates keymap shape before writing', async () => {
    await connected()
    const result = await keyboardStore.setKeymap([[['No']]])
    expect(result._unsafeUnwrapErr().type).toBe('invalid')
  })
})

describe('lock gate', () => {
  it('drops the cached matrix state when locking', async () => {
    await connected()
    expect(keyboardStore.status?.matrixState).not.toBeNull()
    const result = await keyboardStore.lock()
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.status?.lockStatus.locked).toBe(true)
    expect(keyboardStore.status?.matrixState).toBeNull()
  })

  it('reads the gated matrix state back once unlocked', async () => {
    const client = new FakeClient()
    client.locked = true
    await connected(client)
    expect(keyboardStore.status?.matrixState).toBeNull()

    const result = await keyboardStore.unlockPoll()
    expect(result._unsafeUnwrap().locked).toBe(false)
    expect(keyboardStore.status?.matrixState).toEqual({ pressed_bitmap: [0] })
  })

  it('skips the gated matrix poll while locked', async () => {
    const client = new FakeClient()
    client.locked = true
    await connected(client)
    const result = await keyboardStore.refreshMatrixState()
    expect(result._unsafeUnwrap()).toBeNull()
    expect(client.matrixReads).toBe(0)
  })

  it('caches the polled matrix state when unlocked', async () => {
    const client = await connected()
    const before = client.matrixReads
    const result = await keyboardStore.refreshMatrixState()
    expect(result._unsafeUnwrap()).toEqual({ pressed_bitmap: [0] })
    expect(client.matrixReads).toBe(before + 1)
  })
})

describe('matrix polling', () => {
  it('updates the live bitmap on press and release', async () => {
    const client = await connected()
    const read = vi.spyOn(client, 'get_matrix_state')
      .mockResolvedValueOnce({ pressed_bitmap: [2] })
      .mockResolvedValueOnce({ pressed_bitmap: [0] })

    await keyboardStore.refreshMatrixState()
    expect(keyboardStore.status?.matrixState?.pressed_bitmap).toEqual([2])
    await keyboardStore.refreshMatrixState()
    expect(keyboardStore.status?.matrixState?.pressed_bitmap).toEqual([0])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('resumes reading snapshots after a transient rejection', async () => {
    const client = await connected()
    vi.spyOn(client, 'get_matrix_state').mockRejectedValueOnce(rejection('Rejected', 'device rejected Busy'))
    expect((await keyboardStore.refreshMatrixState())._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Busy' })
    expect((await keyboardStore.refreshMatrixState())._unsafeUnwrap()).toEqual({ pressed_bitmap: [0] })
  })
})

describe('matrix tester capture', () => {
  const released = { pressed_bitmap: [0] }
  const visited = { pressed_bitmap: [2] }

  it('returns released taps from firmware and resets and stops the capture', async () => {
    const capture = vi.fn()
      .mockResolvedValueOnce({ pressed: released, tested: released })
      .mockResolvedValueOnce({ pressed: released, tested: visited })
      .mockResolvedValue({ pressed: released, tested: released })
    const client = await connected(Object.assign(new FakeClient(), { matrix_test: capture }))
    const tester = keyboardStore.openMatrixTester()
    const matrixReads = client.matrixReads

    expect((await tester('Start'))._unsafeUnwrap()).toEqual({ pressed: released, tested: released })
    expect((await tester('Sample'))._unsafeUnwrap()).toEqual({ pressed: released, tested: visited })
    expect((await tester('Start'))._unsafeUnwrap()?.tested).toEqual(released)
    await tester('Stop')
    expect(capture.mock.calls).toEqual([['Start'], ['Sample'], ['Start'], ['Stop']])
    expect(client.matrixReads).toBe(matrixReads)
  })

  it('uses snapshots when the client lacks matrix capture', async () => {
    const client = await connected()
    const tester = keyboardStore.openMatrixTester()
    const matrixReads = client.matrixReads

    expect((await tester('Start'))._unsafeUnwrap()).toEqual({ pressed: released, tested: null })
    expect((await tester('Sample'))._unsafeUnwrap()).toEqual({ pressed: released, tested: null })
    expect((await tester('Stop'))._unsafeUnwrap()).toBeNull()
    expect(client.matrixReads).toBe(matrixReads + 2)
  })

  it('uses snapshots for older firmware after a single rejected Start', async () => {
    const capture = vi.fn().mockRejectedValue(rejection('Rejected', 'device rejected UnknownCmd'))
    const client = await connected(Object.assign(new FakeClient(), { matrix_test: capture }))
    const tester = keyboardStore.openMatrixTester()
    const matrixReads = client.matrixReads

    expect((await tester('Start'))._unsafeUnwrap()).toEqual({ pressed: released, tested: null })
    expect((await tester('Sample'))._unsafeUnwrap()).toEqual({ pressed: released, tested: null })
    expect((await tester('Stop'))._unsafeUnwrap()).toBeNull()
    expect(capture.mock.calls).toEqual([['Start']])
    expect(client.matrixReads).toBe(matrixReads + 2)
  })

  it('preserves Busy and prevents an old capture from reaching a replacement connection', async () => {
    const capture = vi.fn().mockRejectedValue(rejection('Rejected', 'device rejected Busy'))
    const client = await connected(Object.assign(new FakeClient(), { matrix_test: capture }))
    const tester = keyboardStore.openMatrixTester()
    const matrixReads = client.matrixReads
    expect((await tester('Start'))._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Busy' })
    expect(client.matrixReads).toBe(matrixReads)

    await keyboardStore.resetStore()
    const replacement = vi.fn()
    await connected(Object.assign(new FakeClient(), { matrix_test: replacement }))
    expect((await tester('Stop'))._unsafeUnwrap()).toBeNull()
    expect(replacement).not.toHaveBeenCalled()
  })
})

async function fullConnected(): Promise<FakeClient> {
  const client = new FakeClient()
  client.caps = FULL_CAPS
  client.morses = [emptyMorse(), emptyMorse()]
  client.forks = [emptyFork()]
  client.encoders = [{ clockwise: 'No', counter_clockwise: 'No' }]
  client.layout.variants[0]!.encoders = [{ id: 0, x: 2.5, y: 0.5, pivot: undefined }]
  return await connected(client)
}

describe('morse / fork / encoder / default layer', () => {
  it('connects when the fork table is shorter than its capacity', async () => {
    // max_forks reports build-time capacity; the firmware answers reads past
    // the live table with Invalid, which ends the scan instead of the connect.
    const client = new FakeClient()
    client.caps = { ...FULL_CAPS, max_forks: 4 }
    client.morses = [emptyMorse(), emptyMorse()]
    client.forks = [emptyFork()]
    client.encoders = [{ clockwise: 'No', counter_clockwise: 'No' }]
    await connected(client)
    expect(keyboardStore.config?.forks).toHaveLength(1)
  })

  it('writes a morse slot optimistically', async () => {
    await fullConnected()
    const morse: Morse = { ...emptyMorse(), actions: [[0b10, 'No']] }
    const result = await keyboardStore.setMorse(1, morse)
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config?.morses[1]).toEqual(morse)
  })

  it('rolls a rejected morse write back', async () => {
    const client = await fullConnected()
    client.failSetMorse = rejection('Rejected', 'device rejected Invalid')
    const morse: Morse = { ...emptyMorse(), actions: [[0b10, 'No']] }
    const result = await keyboardStore.setMorse(0, morse)
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Invalid' })
    expect(keyboardStore.config?.morses[0]).toEqual(emptyMorse())
  })

  it('rejects an out-of-range morse slot without touching the device', async () => {
    const client = await fullConnected()
    const before = client.calls.length
    expect((await keyboardStore.setMorse(2, emptyMorse()))._unsafeUnwrapErr().type).toBe('invalid')
    expect(client.calls).toHaveLength(before)
  })

  it('writes a fork slot', async () => {
    await fullConnected()
    const fork: Fork = { ...emptyFork(), trigger: 'Transparent' }
    const result = await keyboardStore.setFork(0, fork)
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config?.forks[0]).toEqual(fork)
  })

  it('writes an encoder action for one layer', async () => {
    const client = await fullConnected()
    const action: EncoderAction = { clockwise: 'Transparent', counter_clockwise: 'No' }
    const result = await keyboardStore.setEncoder(0, 0, action)
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config?.encoders[0]![0]).toEqual(action)
    expect(client.calls).toContain('set_encoder:0')
  })

  it('sets the default layer and rejects one out of range', async () => {
    const client = await fullConnected()
    expect((await keyboardStore.setDefaultLayer(0)).isOk()).toBe(true)
    expect(client.calls).toContain('set_default_layer:0')
    expect((await keyboardStore.setDefaultLayer(9))._unsafeUnwrapErr().type).toBe('invalid')
  })
})

function exportedBackup() {
  const { info, layout, capabilities } = keyboardStore.device!
  const file = { device: { info, layout, capabilities }, config: keyboardStore.config! }
  return JSON.parse(JSON.stringify(file)) as typeof file
}

async function restoreFile(file: unknown) {
  const result = await keyboardStore.importConfig(parseBackup(JSON.stringify(file)))
  if (result.isErr()) throw new Error(describeKeyboardError(result.error))
  return result.value
}

describe('import', () => {
  it.each(['other model', 'missing info'])('restores matching layouts with %s', async (source) => {
    const client = await fullConnected()
    const { device, config } = exportedBackup()
    const info = source === 'missing info'
      ? undefined
      : {
          vendor_id: 99,
          product_id: 99,
          manufacturer: 'Another maker',
          product_name: 'Another model',
        }
    config.keymap[0]![0]![0] = 'Transparent'
    client.calls.length = 0
    await restoreFile({ device: { ...device, info }, config })
    expect(keyboardStore.config?.keymap).toEqual(config.keymap)
    expect(client.calls).not.toContain('get_device_info')
  })

  it('pads missing layers with transparent keys and idle encoders', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, num_layers: 2, num_encoders: 1 }
    client.keymap = ['No', 'No', 'No', 'No']
    client.encoders = Array.from({ length: 2 }, () => ({ clockwise: 'Transparent', counter_clockwise: 'Transparent' }))
    await connected(client)
    const file = exportedBackup()
    file.config.keymap.pop()
    file.config.encoders[0]!.pop()
    await restoreFile(file)
    expect(keyboardStore.config?.keymap).toEqual([[['No', 'No']], [['Transparent', 'Transparent']]])
    expect(keyboardStore.config?.encoders[0]).toEqual([file.config.encoders[0]![0], { clockwise: 'No', counter_clockwise: 'No' }])
  })

  it('truncates extra layers, falls back to layer zero and disables only dangling actions', async () => {
    await fullConnected()
    const file = exportedBackup()
    file.config.keymap.push([['No', 'Transparent']])
    file.config.keymap[0] = [[{ Single: { LayerToggle: 1 } }, { Single: { LayerOn: 0 } }]]
    file.config.defaultLayer = 1
    const tap = { Key: { Hid: 'X' } } as const
    file.config.encoders[0] = [
      { clockwise: { TapHold: [tap, { OneShotLayer: 1 }, 255] }, counter_clockwise: 'Transparent' },
      { clockwise: 'No', counter_clockwise: 'No' },
    ]
    const notes = await restoreFile(file)
    expect(keyboardStore.config?.keymap).toEqual([[['No', { Single: { LayerOn: 0 } }]]])
    expect(keyboardStore.config?.encoders[0]).toEqual([{ clockwise: { TapHold: [tap, 'No', 255] }, counter_clockwise: 'Transparent' }])
    expect(keyboardStore.config?.defaultLayer).toBe(0)
    expect(notes).toEqual(expect.arrayContaining([expect.stringMatching(/layer/i)]))
  })

  it('restores distinct keys to their physical positions across swapped matrix addresses', async () => {
    const client = await fullConnected()
    for (const key of client.layout.variants[0]!.keys) key.rect.x = Math.fround(key.rect.x + 0.15)
    const file = exportedBackup()
    const variant = file.device.layout.variants[0]!
    for (const key of variant.keys) {
      key.col = 1 - key.col
      key.rect.x = Math.fround(key.rect.x + 3.3)
    }
    for (const encoder of variant.encoders) encoder.x = Math.fround(encoder.x + 3.3)
    const x = { Single: { Key: { Hid: 'X' } } } as const
    const y = { Single: { Key: { Hid: 'Y' } } } as const
    file.config.keymap[0] = [[x, y]]
    await restoreFile(file)
    expect(client.keymap).toEqual([y, x])
    expect(keyboardStore.config?.keymap).toEqual([[[y, x]]])
  })

  it('restores both directions to the corresponding physical encoders across different IDs', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, num_encoders: 2 }
    client.layout.variants[0]!.encoders = [0, 1].map(id => ({ id, x: id + 0.5, y: 1.5, pivot: undefined }))
    client.encoders = Array.from({ length: 2 }, () => ({ clockwise: 'No', counter_clockwise: 'No' }))
    await connected(client)
    const file = exportedBackup()
    for (const encoder of file.device.layout.variants[0]!.encoders) encoder.id = 1 - encoder.id
    file.config.encoders = [
      [{ clockwise: 'Transparent', counter_clockwise: 'No' }],
      [{ clockwise: 'No', counter_clockwise: 'Transparent' }],
    ]
    await restoreFile(file)
    expect(keyboardStore.config?.encoders).toEqual([file.config.encoders[1], file.config.encoders[0]])
  })

  it('restores overlapping switches directly and refuses an ambiguous wiring change before writing', async () => {
    const client = new FakeClient()
    const keys = client.layout.variants[0]!.keys
    keys[1]!.rect = { ...keys[0]!.rect }
    await connected(client)
    const file = exportedBackup()
    file.config.keymap[0]![0]![1] = 'Transparent'
    await restoreFile(file)
    expect(client.keymap).toEqual(['No', 'Transparent'])
    file.device.layout.variants[0]!.keys[1]!.col = 2
    file.config.keymap[0]![0]!.push('Transparent')
    client.calls.length = 0
    await expect(restoreFile(file)).rejects.toThrow(/ambiguous/i)
    expect(client.calls).toEqual(['get_layout'])
  })

  it('uses another variant to distinguish switches that share a physical position', async () => {
    const client = new FakeClient()
    const variant = client.layout.variants[0]!
    variant.keys[1]!.rect = { ...variant.keys[0]!.rect }
    client.layout.variants.push({ ...variant, name: 'Single switch', keys: [variant.keys[0]!] })
    await connected(client)
    const file = exportedBackup()
    for (const variant of file.device.layout.variants) {
      for (const key of variant.keys) key.col = 1 - key.col
    }
    file.config.keymap[0] = [['No', 'Transparent']]
    await restoreFile(file)
    expect(client.keymap).toEqual(['Transparent', 'No'])
  })

  it('refuses a moved encoder on the same model before writing', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    file.device.layout.variants[0]!.encoders[0]!.x = 0
    client.calls.length = 0
    await expect.soft(restoreFile(file)).rejects.toThrow(/layout/i)
    expect(client.calls).toEqual(['get_layout'])
  })

  it('checks every variant mapping independently of the display order and default', async () => {
    const client = new FakeClient()
    const alternate = structuredClone(client.layout.variants[0]!)
    alternate.name = 'Alternate'
    alternate.keys.pop()
    client.layout.variants.push(alternate)
    await connected(client)
    const file = exportedBackup()
    file.device.layout.variants.reverse()
    file.device.layout.variants[0]!.name = 'Renamed variant'
    file.device.layout.default_variant = 1
    await restoreFile(file)

    file.device.layout.default_variant = 0
    await restoreFile(file)
    client.calls.length = 0
    file.device.layout.variants[0]!.keys[0]!.rect.w = 2
    await expect(restoreFile(file)).rejects.toThrow(/layout/i)
    expect(client.calls).toEqual(['get_layout'])
  })

  it('requires a source mapping when restoring onto a custom physical layout', async () => {
    const client = await fullConnected()
    const { device, config } = exportedBackup()
    client.calls.length = 0
    for (const file of [config, { device: { info: device.info }, config }]) {
      await expect(restoreFile(file)).rejects.toThrow(/layout/i)
    }
    expect(client.calls.filter(call => call !== 'get_layout')).toEqual([])
  })

  it('verifies matrix-only exports and legacy configurations against the target matrix', async () => {
    const client = new FakeClient()
    client.layout.variants = []
    await connected(client)
    const { device, config } = exportedBackup()
    config.keymap[0]![0]![1] = 'Transparent'
    for (const file of [config, { device: { layout: device.layout }, config }, { device: { layout: new FakeClient().layout }, config }]) {
      await restoreFile(file)
      expect(keyboardStore.config?.keymap).toEqual(config.keymap)
    }
    config.keymap[0]![0]!.pop()
    client.calls.length = 0
    await expect(restoreFile(config)).rejects.toThrow(/layout|matrix/i)
    expect(client.calls.filter(call => call !== 'get_layout')).toEqual([])
  })

  it('requires explicit physical layouts on both sides when matrix addresses change', async () => {
    const client = new FakeClient()
    for (const key of client.layout.variants[0]!.keys) key.col = 1 - key.col
    await connected(client)
    const { config } = exportedBackup()
    client.calls.length = 0
    await expect(restoreFile(config)).rejects.toThrow(/physical layout/i)
    expect(client.calls).toEqual(['get_layout'])
  })

  it('rejects missing mapped keys and accepts different unused matrix dimensions', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    client.calls.length = 0
    await expect(restoreFile({ ...file, config: { ...file.config, keymap: [[['No']]] } })).rejects.toThrow(/matrix|layout/i)
    expect(client.calls.filter(call => call !== 'get_layout')).toEqual([])
    file.config.keymap[0]![0]!.push('No')
    await restoreFile(file)
    expect(keyboardStore.config?.keymap).toEqual([[['No', 'No']]])
  })

  it('previews occupied slots that cannot fit and restores the keymap and compatible slots', async () => {
    const client = new FakeClient()
    const x = { Single: { Key: { Hid: 'X' } } } as const
    const liveCombo = { actions: [x], output: x, layer: undefined }
    client.caps = { ...CAPS, max_combos: 3, max_combo_keys: 1, max_morses: 1, max_patterns_per_key: 1, max_forks: 2 }
    client.combos = [liveCombo, liveCombo, liveCombo]
    client.morses = [emptyMorse()]
    client.forks = [{ ...emptyFork(), trigger: x, positive_output: x }]
    await connected(client)
    const file = exportedBackup()
    file.config.keymap[0] = [[x, { Morse: 0 }]]
    file.config.combos = [
      { actions: [x], output: 'Transparent', layer: 0 },
      { actions: [x, x], output: 'No', layer: 0 },
    ]
    file.config.morses = [
      { ...emptyMorse(), actions: [[1, x.Single], [2, x.Single]] },
      emptyMorse(),
      { ...emptyMorse(), profile: { ...emptyMorse().profile, hold_timeout_ms: 200 } },
    ]
    file.config.forks = []
    const backup = parseBackup(JSON.stringify(file))
    client.calls.length = 0
    const preview = (await keyboardStore.previewImport(backup))._unsafeUnwrap()
    expect(preview).toEqual(expect.arrayContaining([
      expect.stringMatching(/combo 1.*triggers/i),
      expect.stringMatching(/morse slot 0.*patterns/i),
      expect.stringMatching(/morse slots.*capacity.*\(2\)/i),
    ]))
    expect(client.calls).toEqual([])
    expect((await keyboardStore.importConfig(backup))._unsafeUnwrap()).toEqual(preview)
    expect(keyboardStore.config?.keymap).toEqual([[[x, 'No']]])
    expect(keyboardStore.config?.combos).toEqual([file.config.combos[0], liveCombo, liveCombo])
    expect(keyboardStore.config?.morses).toEqual([emptyMorse()])
    expect(keyboardStore.config?.forks).toEqual(client.forks)
    expect(client.calls).not.toContain('set_fork:0')
  })

  it.each([true, false])('fits macros individually and disables triggers for skipped macros (writable %s)', async (writable) => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2, macro_space_size: 4, macros_writable: writable }
    client.macros = [[], writable ? [] : [{ Char: 66 }]]
    await connected(client)
    const file = exportedBackup()
    file.config.macros = [[{ Char: 65 }, { Char: 65 }, { Char: 65 }], [{ Char: 66 }], []]
    file.config.keymap[0] = [[{ Single: { TriggerMacro: 0 } }, { Single: { TriggerMacro: 1 } }]]
    client.calls.length = 0
    const notes = await restoreFile(file)
    expect(notes).toEqual(expect.arrayContaining([expect.stringMatching(writable ? /macro 0.*memory/i : /macro 0.*read-only/i)]))
    expect(keyboardStore.config?.keymap).toEqual([[['No', { Single: { TriggerMacro: 1 } }]]])
    expect(keyboardStore.config?.macros).toEqual([[], [{ Char: 66 }]])
    expect(client.calls.filter(call => call.startsWith('write_macro'))).toEqual(writable ? ['write_macro 1'] : [])
  })

  it('checks the connected keyboard again when applying a previously selected backup', async () => {
    const client = await connected()
    const backup = parseBackup(JSON.stringify(exportedBackup()))
    client.layout = { ...client.layout, variants: [{ ...client.layout.variants[0]!, keys: [] }] }
    client.calls.length = 0
    const result = await keyboardStore.importConfig(backup)
    expect(result._unsafeUnwrapErr()).toMatchObject({ type: 'invalid', cause: expect.stringMatching(/layout/i) })
    expect(client.calls).toEqual(['get_layout'])
  })

  it('restores Rynk 0.2 steno keys and all-layer overrides', async () => {
    await fullConnected()
    const { device, config } = exportedBackup()
    const backup = JSON.stringify({
      device,
      config: { ...config, keymap: [[[{ Single: { Steno: 0 } }, { Single: { Steno: 63 } }]]] },
    }, (key, value) => key === 'layers' ? undefined : value)
    expect((await keyboardStore.importConfig(parseBackup(backup))).isOk()).toBe(true)
    expect(keyboardStore.config?.keymap[0]?.[0]).toEqual([{ Single: { Steno: 'S1' } }, { Single: { Steno: 'X26' } }])
    expect(keyboardStore.config?.forks[0]?.layers).toBe(0xFFFFFFFF)
  })

  it('restores every table to another unit of the same model and layout', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    file.device.info.serial_number = 'another unit'
    file.device.info.rmk_version.patch++
    file.device.layout.variants[0]!.keys.reverse()
    file.config.keymap[0]![0]![1] = 'Transparent'
    client.calls.length = 0
    await restoreFile(file)
    expect(client.calls.slice(0, 2)).toEqual(['get_layout', 'set_behavior'])
    for (const call of ['set_behavior', 'set_default_layer:0', 'write_all_keymap', 'write_all_combos', 'write_all_morses', 'set_fork:0', 'set_encoder:0']) {
      expect(client.calls).toContain(call)
    }
    // The store shows the device's own view, re-read after the writes.
    expect(keyboardStore.config?.keymap[0]![0]![1]).toBe('Transparent')
  })
})

describe('link death', () => {
  it('tears the session down when a request hits a dead link', async () => {
    const client = await connected()
    client.failSetKey = rejection('Disconnected', 'link closed')
    const result = await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(result._unsafeUnwrapErr().type).toBe('transport')
    // The teardown is kicked off from the chain; let it settle.
    await vi.waitFor(() => expect(keyboardStore.connection?.phase).toBe('error'))
    expect(keyboardStore.config).toBeNull()
    expect(keyboardStore.device).toBeNull()
    expect(client.freed).toBe(true)
  })

  it('tears the session down when the topic loop sees EOF', async () => {
    const client = await connected()
    client.die()
    await vi.waitFor(() => expect(keyboardStore.connection?.phase).toBe('error'))
    expect(keyboardStore.connection?.cause?.type).toBe('transport')
    expect(keyboardStore.status).toBeNull()
    expect(client.freed).toBe(true)
  })

  it('rejects writes issued after the link died', async () => {
    const client = await connected()
    client.die()
    await vi.waitFor(() => expect(keyboardStore.connection?.phase).toBe('error'))
    const result = await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(result._unsafeUnwrapErr().type).toBe('invalid')
  })
})

describe('ble', () => {
  async function bleConnected(caps = BLE_CAPS): Promise<FakeClient> {
    const client = new FakeClient()
    client.caps = caps
    const count = caps.num_ble_profiles + Number(caps.dongle_profile !== undefined)
    client.connectionStatus.ble = Array.from({ length: count }, () => ({ state: 'Inactive', bonded: false }))
    return await connected(client)
  }

  it('takes selection and all profile states from connection pushes', async () => {
    const client = await bleConnected()
    client.calls.length = 0
    expect((await keyboardStore.switchBleProfile(1)).isOk()).toBe(true)
    expect(client.calls).toEqual(['switch_ble_profile:1'])
    expect(keyboardStore.status?.connectionStatus.selected).toBe(0)

    const snapshot: ConnectionStatus = {
      ...client.connectionStatus,
      selected: 1,
      ble: [
        { state: 'Connected', bonded: true },
        { state: 'Connected', bonded: true },
        { state: 'Inactive', bonded: false },
      ],
    }
    client.pushTopic!({ ConnectionChange: snapshot })
    await vi.waitFor(() => expect(keyboardStore.status?.connectionStatus).toEqual(snapshot))
  })

  it('allows switching, disconnecting and clearing the advertised dongle slot', async () => {
    const client = await bleConnected({ ...BLE_CAPS, dongle_profile: 3 })
    client.calls.length = 0
    expect((await keyboardStore.switchBleProfile(3)).isOk()).toBe(true)
    expect((await keyboardStore.disconnectBleProfile(3)).isOk()).toBe(true)
    expect((await keyboardStore.clearBleProfile(3)).isOk()).toBe(true)
    expect(client.calls).toEqual(['switch_ble_profile:3', 'disconnect_ble_profile:3', 'clear_ble_profile:3'])
  })

  it('rejects an out-of-range slot without touching the device', async () => {
    const client = await bleConnected()
    const before = client.calls.length
    expect((await keyboardStore.switchBleProfile(3))._unsafeUnwrapErr().type).toBe('invalid')
    expect(client.calls).toHaveLength(before)
  })

  it('rejects profile commands on a device without BLE', async () => {
    // The default fixture reports ble_enabled: false.
    await connected()
    const result = await keyboardStore.switchBleProfile(0)
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'invalid', cause: 'device has no BLE' })
  })
})

describe('storage reset', () => {
  it('closes the session after a full reset instead of reading during reboot', async () => {
    const client = await connected()
    await keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(keyboardStore.config?.keymap[0]![0]![1]).toBe('Transparent')

    const result = await keyboardStore.storageReset('Full')
    expect(result.isOk()).toBe(true)
    expect(client.calls[client.calls.length - 1]).toBe('storage_reset:Full')
    expect(client.keymap).toEqual(['No', 'No'])
    expect(keyboardStore.connection?.phase).toBe('disconnected')
    expect(keyboardStore.config).toBeNull()
    expect(client.freed).toBe(true)
  })

  it('keeps the session if a full reset is rejected while locked', async () => {
    const client = await connected()
    await keyboardStore.lock()

    const result = await keyboardStore.storageReset('Full')
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Locked' })
    expect(keyboardStore.connection?.phase).toBe('connected')
    expect(client.freed).toBe(false)
  })

  it('surfaces Unimplemented and leaves the session alone', async () => {
    const client = await connected()
    const result = await keyboardStore.storageReset('LayoutOnly')
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Unimplemented' })
    expect(keyboardStore.connection?.phase).toBe('connected')
    expect(client.freed).toBe(false)
  })
})

describe('session-ending commands', () => {
  for (const [name, call] of [
    ['reboot', () => keyboardStore.reboot()],
    ['bootloader_jump', () => keyboardStore.bootloaderJump()],
  ] as const) {
    it(`${name} tears the session down before it settles`, async () => {
      const client = await connected()
      const result = await call()
      expect(result.isOk()).toBe(true)
      expect(client.calls).toContain(name)
      // Awaited, not fire-and-forget: no waitFor here on purpose.
      expect(keyboardStore.connection).toEqual({ phase: 'disconnected', label: 'Fake60' })
      expect(keyboardStore.device).toBeNull()
      expect(keyboardStore.config).toBeNull()
      expect(client.freed).toBe(true)
    })

    it(`${name} still tears down when the ack never lands`, async () => {
      const client = await connected()
      // The device resets mid-command: the reply is a rejection, not a dead link.
      client.failEndSession = rejection('Rejected', 'device rejected NotReady')
      const result = await call()
      expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'NotReady' })
      expect(keyboardStore.connection).toEqual({ phase: 'disconnected', label: 'Fake60' })
      expect(client.freed).toBe(true)
    })
  }

  it('reports disconnected, not link lost, when the device drops the link first', async () => {
    const client = await connected()
    client.failEndSession = rejection('Disconnected', 'link closed')
    const result = await keyboardStore.reboot()
    expect(result._unsafeUnwrapErr().type).toBe('transport')
    // The death path fires too; the user-initiated teardown is the one that sticks.
    expect(keyboardStore.connection).toEqual({ phase: 'disconnected', label: 'Fake60' })
    expect(client.freed).toBe(true)
  })

  it('rejects a reboot after the link died without relabelling the phase', async () => {
    const client = await connected()
    client.die()
    await vi.waitFor(() => expect(keyboardStore.connection?.phase).toBe('error'))
    expect((await keyboardStore.reboot())._unsafeUnwrapErr().type).toBe('invalid')
    // The command never reached the device, so 'link lost' must survive.
    expect(keyboardStore.connection?.phase).toBe('error')
  })
})

describe('disconnect', () => {
  it('keeps the label and frees the client', async () => {
    const client = await connected()
    await keyboardStore.disconnect()
    expect(keyboardStore.connection).toEqual({ phase: 'disconnected', label: 'Fake60' })
    expect(keyboardStore.config).toBeNull()
    expect(client.freed).toBe(true)
  })

  it('resetStore leaves no connection state', async () => {
    await connected()
    await keyboardStore.resetStore()
    expect(keyboardStore.connection).toBeNull()
  })
})

describe('native macros', () => {
  it('replaces only the selected slot and rolls back a rejected write', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2 }
    client.macros = [[{ Char: 65 }], [{ Char: 66 }]]
    await connected(client)
    expect(keyboardStore.config?.macros).toEqual(client.macros)
    expect((await keyboardStore.setMacro(0, [{ Char: 67 }])).isOk()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual([[{ Char: 67 }], [{ Char: 66 }]])
    client.failSetMacro = rejection('Rejected', 'device rejected StorageFault')
    expect((await keyboardStore.setMacro(0, [])).isErr()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual([[{ Char: 67 }], [{ Char: 66 }]])
    expect(client.calls.filter(c => c.startsWith('write_macro'))).toEqual(['write_macro 0', 'write_macro 0'])
  })
  it('imports a macro that moves slots by writing the shrinking one first', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2, macro_space_size: 5 }
    client.macros = [[], [{ Char: 65 }, { Char: 65 }, { Char: 65 }]]
    await connected(client)
    const file = exportedBackup()
    const { config } = file
    config.macros = [[{ Char: 66 }, { Char: 66 }, { Char: 66 }], []]
    await restoreFile(file)
    expect(client.calls.filter(c => c.startsWith('write_macro'))).toEqual(['write_macro 1', 'write_macro 0'])
    expect(keyboardStore.config?.macros).toEqual(config.macros)
  })
  it('rejects read-only, oversized, and nested macros before sending', async () => {
    const client = new FakeClient()
    // Room for a one-op macro in each slot, not a two-op one beside another.
    client.caps = { ...CAPS, max_macros: 2, macro_space_size: 4 }
    client.macros = [[], [{ Char: 66 }]]
    await connected(client)
    expect(keyboardStore.macroBytes).toBe(3)
    expect((await keyboardStore.setMacro(0, [{ Char: 65 }, { Char: 66 }])).isErr()).toBe(true)
    expect((await keyboardStore.setMacro(0, [{ Tap: { TriggerMacro: 0 } }])).isErr()).toBe(true)
    await keyboardStore.disconnect()
    client.caps = { ...client.caps, macros_writable: false }
    await connected(client)
    expect((await keyboardStore.setMacro(0, [])).isErr()).toBe(true)
    expect(client.calls.filter(c => c.startsWith('write_macro'))).toEqual([])
  })
})
