import type { AutoMouseLayer, BatteryStatus, Combo, ConnectedDevice, ConnectionStatus, DeviceCapabilities, EncoderAction, Fork, KeyAction, KeyGroup, LayoutInfo, MacroOp, Morse, RynkClient, StickyProfile, StorageResetMode, TopicEvent } from '../../rynk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_MODIFIERS } from '../../lib/action-eq'
import { parseBackup } from '../../lib/backup'
import { describeKeyboardError } from './errors'
import { emptyFork, emptyKeyGroup, emptyMorse } from './slots'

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
  max_sticky_profiles: 0,
  max_key_group_items: 16,
  key_group_pool_size: 32,
  num_auto_mouse_layers: 0,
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
function positions(...cols: number[]): KeyGroup {
  return { ...emptyKeyGroup(), keys: cols.map(col => ({ Pos: { row: 0, col } })) }
}

function autoMouse(patch: Partial<AutoMouseLayer> = {}): AutoMouseLayer {
  return {
    device_id: undefined,
    target_layer: 0,
    timeout_ms: 500,
    threshold: 1,
    deactivate_on_key: false,
    deactivate_except: emptyKeyGroup(),
    reset_timeout_on_key: false,
    ...patch,
  }
}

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
  unlockKeys: [number, number][] = []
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
  stickyDefault: StickyProfile = {
    release_on: { key: 'BeforePress', layer_change: true },
    ignore: emptyKeyGroup(),
    wait_timeout_ms: 1000,
    hold_timeout_ms: 250,
  }

  stickyProfiles: StickyProfile[] = []
  autoMouseLayers: AutoMouseLayer[] = []
  private checkGroup(before: KeyGroup | undefined, next: KeyGroup) {
    const groups = [...[this.stickyDefault, ...this.stickyProfiles].map(p => p.ignore), ...this.autoMouseLayers.map(entry => entry.deactivate_except)]
    const used = groups.reduce((sum, { keys }) => sum + keys.length, 0)
    if (!before || used - before.keys.length + next.keys.length > this.caps.key_group_pool_size)
      throw rejection('Rejected', 'device rejected Invalid')
  }

  get_sticky_profile(index: number) {
    return this.log(`get_sticky_profile:${index}`, structuredClone(index === 255 ? this.stickyDefault : this.stickyProfiles[index]!))
  }

  async set_sticky_profile(index: number, profile: StickyProfile) {
    this.calls.push(`set_sticky_profile:${index}`)
    this.checkGroup((index === 255 ? this.stickyDefault : this.stickyProfiles[index])?.ignore, profile.ignore)
    if (index === 255) this.stickyDefault = profile
    else this.stickyProfiles[index] = profile
  }

  get_auto_mouse_layer(index: number) { return this.log(`get_auto_mouse_layer:${index}`, structuredClone(this.autoMouseLayers[index]!)) }
  async set_auto_mouse_layer(index: number, entry: AutoMouseLayer) {
    this.calls.push(`set_auto_mouse_layer:${index}`)
    this.checkGroup(this.autoMouseLayers[index]?.deactivate_except, entry.deactivate_except)
    this.autoMouseLayers[index] = entry
  }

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
      key_positions: this.unlockKeys,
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

  get_sleep_state() { return this.log('get_sleep_state', 'Active') }
  get_wpm() { return this.log('get_wpm', 0) }

  get_key(layer: number, row: number, col: number) {
    return this.log('get_key', this.keymap[(layer * this.caps.num_rows + row) * this.caps.num_cols + col]!)
  }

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

  behavior?: object
  async set_behavior(behavior: object) {
    this.calls.push('set_behavior')
    this.behavior = behavior
  }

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
    return { locked: false, unlocking: false, remaining_keys: 0, key_positions: this.unlockKeys }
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

  sendRestart?: () => void
  reboot() { return this.endSession('reboot') }
  bootloader_jump() { return this.endSession('bootloader_jump') }

  /// The real device resets before it can ack, so tests queue the failure that
  /// stands in for that — the store must still drop the session.
  private async endSession(name: string) {
    this.calls.push(name)
    const fail = this.failEndSession
    this.failEndSession = null
    if (fail) throw fail
    this.sendRestart?.()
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
  connectClient.mockImplementation(async (peer) => {
    client.sendRestart = () => queueMicrotask(() => void peer.send(Uint8Array.of(2, 1, 0)))
    return { client: client as unknown as RynkClient, major: 1, minor: 0 }
  })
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

  it('keeps fallback serial profile IDs local to the connected keyboard', async () => {
    await connected(Object.assign(new FakeClient(), { serialNumber: 'rynk:RMK', keymap: [custom, 'No'] satisfies KeyAction[] }))
    expect(keyboardStore.tapHoldProfileIds).toEqual([0])
    await keyboardStore.resetStore()
    await connected(Object.assign(new FakeClient(), { serialNumber: 'rynk:RMK' }))
    expect(keyboardStore.tapHoldProfileIds).toEqual([])
  })

  it.each(['x', 'rynk:RMK'])('keeps an imported profile unverified across reconnections with serial %s', async (serialNumber) => {
    const client = await connected(Object.assign(new FakeClient(), { serialNumber }))
    const file = exportedBackup()
    file.config.keymap[0]![0]![0] = custom
    await restoreFile(file)
    await keyboardStore.setKey(0, 0, 0, { TapHold: [{ Key: { Hid: 'X' } }, { Key: { Hid: 'LShift' } }, 0] })
    expect(keyboardStore.tapHoldProfileIds).toEqual([])
    await keyboardStore.resetStore()
    await connected(client)
    expect(keyboardStore.tapHoldProfileIds).toEqual([])
    const preview = await keyboardStore.previewImport(parseBackup(JSON.stringify(file)))
    expect(preview._unsafeUnwrap().join(' ')).toMatch(/profile 0/)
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
    expect(client.matrixReads).toBe(0)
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
  it('composes quick edits to a rule while earlier writes are queued', async () => {
    const client = await fullConnected()
    const set = (flag: 'left_shift' | 'left_ctrl' | 'left_alt') => {
      const fork = keyboardStore.config!.forks[0]!
      return keyboardStore.setFork(0, { ...fork, kept_modifiers: { ...fork.kept_modifiers, [flag]: true } })
    }
    await Promise.all([set('left_shift'), set('left_ctrl'), set('left_alt')])
    expect(client.forks[0]?.kept_modifiers).toMatchObject({ left_shift: true, left_ctrl: true, left_alt: true })
  })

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

  it('keeps a remotely changed hold action when editing a profile from a stale view', async () => {
    const client = new FakeClient()
    client.caps = BLE_CAPS
    const tap = { Key: { Hid: 'A' } } as const
    const hold = { Key: { Hid: 'LAlt' } } as const
    client.keymap[0] = { TapHold: [tap, hold, 0] }
    await connected(client)
    client.keymap[0] = { TapHold: [tap, { Key: { Hid: 'LShift' } }, 0] }
    const result = await keyboardStore.setKey(0, 0, 0, { TapHold: [tap, hold, 1] })
    expect(result.isErr()).toBe(true)
    expect(client.calls).not.toContain('set_key:0,0,0')
    expect(keyboardStore.config?.keymap[0]![0]).toEqual(client.keymap)
  })

  it('reloads an encoder instead of overwriting the direction edited by another client', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, num_encoders: 1 }
    client.encoders = [{ clockwise: 'No', counter_clockwise: 'No' }]
    await connected(client)
    client.encoders[0]!.clockwise = 'Transparent'
    const result = await keyboardStore.setEncoder(0, 0, { clockwise: 'No', counter_clockwise: 'Transparent' })
    expect(result.isErr()).toBe(true)
    expect(client.calls).not.toContain('set_encoder:0')
    expect(keyboardStore.config?.encoders[0]![0]).toEqual(client.encoders[0])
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

  it('reconciles a change applied in RAM before a storage failure', async () => {
    const client = await connected()
    client.set_key = async () => {
      client.keymap[0] = 'Transparent'
      throw new Error('StorageFault')
    }
    const result = await keyboardStore.setKey(0, 0, 0, 'Transparent')
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'StorageFault' })
    expect(keyboardStore.config?.keymap[0]![0]).toEqual(client.keymap)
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

describe('matrix polling', () => {
  it('reads the matrix only on demand while unlocked', async () => {
    const client = await connected()
    const poll = keyboardStore.openMatrixTester()
    await keyboardStore.lock()
    expect(keyboardStore.status?.lockStatus.locked).toBe(true)
    expect((await poll())._unsafeUnwrap()).toBeNull()
    const result = await keyboardStore.unlockPoll()
    expect(result._unsafeUnwrap().locked).toBe(false)
    expect(client.matrixReads).toBe(0)
    expect((await poll())._unsafeUnwrap()).toEqual({ pressed_bitmap: [0] })
    expect(client.matrixReads).toBe(1)
  })

  it('updates the live bitmap on press and release', async () => {
    const client = await connected()
    const read = vi.spyOn(client, 'get_matrix_state')
      .mockResolvedValueOnce({ pressed_bitmap: [2] })
      .mockResolvedValueOnce({ pressed_bitmap: [0] })
    const poll = keyboardStore.openMatrixTester()
    expect((await poll())._unsafeUnwrap()?.pressed_bitmap).toEqual([2])
    expect((await poll())._unsafeUnwrap()?.pressed_bitmap).toEqual([0])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it.each(['NotReady', 'Locked'])('ends stale matrix testing after a receiver reports %s', async (code) => {
    const client = await connected()
    client.locked = code === 'Locked'
    vi.spyOn(client, 'get_matrix_state').mockRejectedValueOnce(new Error(code))
    const read = keyboardStore.openMatrixTester()
    expect((await read()).isErr()).toBe(true)
    expect(keyboardStore.connection?.phase).toBe('error')
  })

  it('resumes reading snapshots after a transient rejection', async () => {
    const client = await connected()
    vi.spyOn(client, 'get_matrix_state').mockRejectedValueOnce(rejection('Rejected', 'device rejected Busy'))
    const poll = keyboardStore.openMatrixTester()
    expect((await poll())._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Busy' })
    expect((await poll())._unsafeUnwrap()).toEqual({ pressed_bitmap: [0] })
  })

  it('does not sample a replacement keyboard with a previous tester', async () => {
    await connected()
    const read = keyboardStore.openMatrixTester()
    await keyboardStore.resetStore()
    const next = await connected()
    expect((await read())._unsafeUnwrap()).toBeNull()
    expect(next.matrixReads).toBe(0)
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

  it('edits the default and numbered sticky profiles separately', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_sticky_profiles: 2 }
    client.stickyProfiles = [client.stickyDefault, client.stickyDefault]
    await connected(client)
    const before = keyboardStore.config!.stickyDefault
    expect(keyboardStore.config?.stickyProfiles).toHaveLength(2)
    const next = { ...before, wait_timeout_ms: 650 }
    expect((await keyboardStore.setStickyProfile(255, next)).isOk()).toBe(true)
    expect(client.stickyDefault).toEqual(next)
    expect(client.stickyProfiles).toEqual([before, before])
    const quick = { ...before, release_on: { key: 'AfterPress', layer_change: false } } as const
    expect((await keyboardStore.setStickyProfile(1, quick)).isOk()).toBe(true)
    expect(client.stickyProfiles).toEqual([before, quick])
    expect(keyboardStore.config).toMatchObject({ stickyDefault: next, stickyProfiles: [before, quick] })
    expect((await keyboardStore.setStickyProfile(2, quick))._unsafeUnwrapErr().type).toBe('invalid')
  })

  it('shares key group space between sticky profiles and auto mouse layers', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, key_group_pool_size: 4, max_key_group_items: 3, num_auto_mouse_layers: 1 }
    client.autoMouseLayers = [autoMouse({ deactivate_except: positions(0, 1, 2) })]
    await connected(client)
    const { stickyDefault, autoMouseLayers: [entry] } = keyboardStore.config!
    client.calls.length = 0
    expect(describeKeyboardError((await keyboardStore.setStickyProfile(255, { ...stickyDefault, ignore: positions(0, 1) }))._unsafeUnwrapErr())).toMatch(/no room/i)
    expect((await keyboardStore.setAutoMouseLayer(0, { ...entry!, deactivate_except: positions(0, 1, 2, 3) })).isErr()).toBe(true)
    expect(client.calls).toEqual([])
    expect((await keyboardStore.setAutoMouseLayer(0, { ...entry!, deactivate_except: positions(0) })).isOk()).toBe(true)
    expect((await keyboardStore.setStickyProfile(255, { ...stickyDefault, ignore: positions(0, 1) })).isOk()).toBe(true)
    expect(client.stickyDefault.ignore).toEqual(positions(0, 1))
  })

  it('edits one auto mouse entry and keeps each pointing device in one entry', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, num_auto_mouse_layers: 2 }
    client.autoMouseLayers = [autoMouse(), autoMouse({ device_id: 1, timeout_ms: 600 })]
    await connected(client)
    const [any, second] = keyboardStore.config!.autoMouseLayers
    const next = { ...second!, timeout_ms: 70000, threshold: 4 }
    expect((await keyboardStore.setAutoMouseLayer(1, next)).isOk()).toBe(true)
    expect(client.autoMouseLayers).toEqual([any, next])
    expect(keyboardStore.config?.autoMouseLayers).toEqual([any, next])
    client.calls.length = 0
    expect(describeKeyboardError((await keyboardStore.setAutoMouseLayer(1, { ...next, device_id: undefined }))._unsafeUnwrapErr())).toMatch(/already has auto mouse/i)
    expect((await keyboardStore.setAutoMouseLayer(2, next)).isErr()).toBe(true)
    expect(client.calls).toEqual([])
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

  it('refreshes the default layer independently from the current layer', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, num_layers: 2 }
    client.keymap = ['No', 'No', 'No', 'No']
    await connected(client)
    const stop = keyboardStore.watchDefaultLayer()
    client.pushTopic?.({ LayerChange: 1 })
    await vi.waitFor(() => expect(keyboardStore.status?.currentLayer).toBe(1))
    expect(keyboardStore.config?.defaultLayer).toBe(0)
    client.defaultLayer = 1
    client.pushTopic?.({ LayerChange: 1 })
    await vi.waitFor(() => expect(keyboardStore.config?.defaultLayer).toBe(1))
    stop?.()
    client.defaultLayer = 0
    expect((await keyboardStore.exportConfig())._unsafeUnwrap().defaultLayer).toBe(0)
  })

  it('remaps wireless functions instead of turning Next into Clear on a smaller board', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, num_ble_profiles: 1 }
    await connected(client)
    const file = exportedBackup()
    file.device.capabilities = BLE_CAPS
    file.config.keymap[0] = [[{ Single: { User: 3 } }, { TapHold: [{ User: 2 }, { User: 4 }, 255] }]]
    const notes = await restoreFile(file)
    expect(keyboardStore.config?.keymap[0]).toEqual([[{ Single: { User: 1 } }, { TapHold: ['No', { User: 2 }, 255] }]])
    expect(notes.join(' ')).toMatch(/disabled/)
  })

  it('moves a legacy dongle key and clears a fork whose trigger cannot be restored', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, num_ble_profiles: 1, dongle_profile: 1, max_forks: 1 }
    client.forks = [emptyFork()]
    await connected(client)
    const { device, config } = exportedBackup()
    const capabilities = { ...BLE_CAPS, max_morse: 0 }
    config.keymap[0]![0]![0] = { Single: { User: 8 } }
    config.forks[0] = { ...emptyFork(), trigger: { Single: { User: 2 } }, negative_output: { Single: { LayerOn: 0 } } }
    const notes = await restoreFile({ device: { ...device, capabilities }, config })
    expect(keyboardStore.config?.keymap[0]![0]![0]).toEqual({ Single: { User: 6 } })
    expect(notes.join(' ')).toMatch(/Fork 0/)
    expect(client.forks).toEqual([emptyFork()])
  })

  it('preserves compiled tap-hold profiles when the target has fewer Morse slots', async () => {
    await connected()
    const file = exportedBackup()
    file.config.morses = [emptyMorse()]
    file.config.keymap[0]![0]![0] = { TapHold: [{ Key: { Hid: 'A' } }, { LayerOn: 0 }, 0] }
    const notes = await restoreFile(file)
    expect(notes.join(' ')).toMatch(/profile 0/)
    expect(keyboardStore.tapHoldProfileIds).toEqual([])
    expect(keyboardStore.config?.keymap).toEqual(file.config.keymap)
  })

  it('reads back changes already applied when a later restore write fails', async () => {
    const client = await connected()
    const file = exportedBackup()
    file.config.keymap[0]![0]![1] = 'Transparent'
    vi.spyOn(client, 'write_all_combos').mockRejectedValueOnce(new Error('Busy'))
    const result = await keyboardStore.importConfig(parseBackup(JSON.stringify(file)))
    expect(result._unsafeUnwrapErr()).toEqual({ type: 'rynk', code: 'Busy' })
    expect(keyboardStore.config?.keymap).toEqual(file.config.keymap)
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
      { clockwise: { TapHold: [tap, { LayerOn: 1 }, 255] }, counter_clockwise: 'Transparent' },
      { clockwise: 'No', counter_clockwise: 'No' },
    ]
    const notes = await restoreFile(file)
    expect(keyboardStore.config?.keymap).toEqual([[['No', { Single: { LayerOn: 0 } }]]])
    expect(keyboardStore.config?.encoders[0]).toEqual([{ clockwise: { TapHold: [tap, 'No', 255] }, counter_clockwise: 'Transparent' }])
    expect(keyboardStore.config?.defaultLayer).toBe(0)
    expect(notes).toEqual(expect.arrayContaining([expect.stringMatching(/layer/i)]))
  })

  it('keeps a saved fork with no trigger and adjusts storage actions on a volatile board', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, storage_enabled: false, max_forks: 1 }
    client.forks = [emptyFork()]
    await connected(client)
    const file = exportedBackup()
    file.config.keymap[0] = [[{ Single: { PersistentDefaultLayer: 0 } }, { Single: { KeyboardControl: 'ClearEeprom' } }]]
    file.config.forks[0]!.match_any.modifiers.left_shift = true
    const notes = await restoreFile(file)
    expect(notes.join(' ')).toMatch(/unset trigger/)
    expect(client.forks).toEqual(file.config.forks)
    expect(client.keymap).toEqual([{ Single: { DefaultLayer: 0 } }, 'No'])
  })

  it('disables a fork with a missing output but keeps an intentional No', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    const trigger = { Single: { Key: { Hid: 'A' } } } as const
    file.config.forks[0] = { ...emptyFork(), trigger, positive_output: { Single: { TriggerMacro: 3 } } }
    const notes = await restoreFile(file)
    expect(notes.join(' ')).toMatch(/Fork 0/)
    expect(client.forks).toEqual([emptyFork()])
    file.config.forks[0].positive_output = 'No'
    await restoreFile(file)
    expect(client.forks[0]?.trigger).toEqual(trigger)
  })

  it('rejects a zero Morse pattern before applying any table', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    file.config.morses[0]!.actions = [[0, { Key: { Hid: 'A' } }]]
    client.calls.length = 0
    await expect(restoreFile(file)).rejects.toThrow(/Morse pattern/)
    expect(client.calls).toEqual([])
  })

  it('rejects an unknown HID name in a combo before applying any table', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_combos: 1 }
    client.combos = [{ actions: [], output: 'No', layer: undefined }]
    await connected(client)
    const file = exportedBackup()
    client.calls.length = 0
    await expect(restoreFile({ ...file, config: {
      ...file.config,
      combos: [{ actions: [{ Single: { Key: { Hid: 'LeftShfit' } } }], output: 'No' }],
    } })).rejects.toThrow(/LeftShfit/)
    expect(client.calls).toEqual([])
  })

  it('keeps live forks when none of the saved layers exist', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    file.config.forks[0] = { ...emptyFork(), trigger: { Single: { LayerOn: 0 } }, layers: 4 }
    const notes = await restoreFile(file)
    expect(notes.join(' ')).toMatch(/Fork 0.*layers/)
    expect(client.forks).toEqual([emptyFork()])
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

  it('disables transparent combo outputs without changing transparent keymap cells', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_combos: 1 }
    client.combos = [{ actions: [], output: 'No', layer: undefined }]
    await connected(client)
    const file = exportedBackup()
    file.config.keymap[0]![0]![0] = 'Transparent'
    file.config.combos[0] = { actions: [{ Single: { Key: { Hid: 'X' } } }], output: 'Transparent', layer: undefined }
    const notes = await restoreFile(file)
    expect(notes.join(' ')).toMatch(/Combo 0/)
    expect(client.combos[0]?.output).toBe('No')
    expect(client.keymap[0]).toBe('Transparent')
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
      { actions: [x], output: { Single: { Key: { Hid: 'Y' } } }, layer: 0 },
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

  it('converts Rynk 0.3 one-shots to sticky keys and disables the ones that can no longer be nested', async () => {
    const client = new FakeClient()
    client.caps = { ...FULL_CAPS, num_cols: 4, max_macros: 1 }
    client.layout = { ...client.layout, variants: [] }
    client.keymap = ['No', 'No', 'No', 'No']
    client.morses = [emptyMorse(), emptyMorse()]
    client.forks = [emptyFork()]
    client.encoders = [{ clockwise: 'No', counter_clockwise: 'No' }]
    client.macros = [[]]
    await connected(client)
    const { device, config } = exportedBackup()
    const { stickyDefault: _, stickyProfiles: __, ...tables } = config
    const shift = { ...NO_MODIFIERS, left_shift: true }
    const tap = { Key: { Hid: 'X' } } as const
    const notes = await restoreFile({
      device,
      config: {
        ...tables,
        behavior: { combo_timeout_ms: 50, oneshot_timeout_ms: 700 },
        keymap: [[[
          { Single: { OneShotModifier: shift } },
          { Single: { OneShotKey: 'Tab' } },
          { Single: { OneShotLayer: 1 } },
          { TapHold: [tap, { OneShotModifier: shift }, 255] },
        ]]],
        encoders: [[{ clockwise: { Single: { OneShotLayer: 0 } }, counter_clockwise: 'No' }]],
        morses: [{ ...emptyMorse(), actions: [[2, { OneShotLayer: 0 }]] }, emptyMorse()],
        macros: [[{ Tap: { OneShotModifier: shift } }]],
      },
    })
    expect(keyboardStore.config?.keymap[0]![0]).toEqual([
      { Sticky: [{ Modifier: shift }, 255] },
      { Sticky: [{ Key: { Hid: 'Tab' } }, 255] },
      'No',
      { TapHold: [tap, 'No', 255] },
    ])
    expect(keyboardStore.config?.encoders[0]![0]!.clockwise).toEqual({ Sticky: [{ LayerOn: 0 }, 255] })
    expect(keyboardStore.config?.morses[0]!.actions).toEqual([[2, 'No']])
    expect(keyboardStore.config?.macros[0]).toEqual([{ Tap: 'No' }])
    expect(notes.join(' ')).toMatch(/one-shot actions inside/i)
    expect(client.behavior).toEqual({ combo_timeout_ms: 50 })
    expect(client.stickyDefault).toMatchObject({ wait_timeout_ms: 700, hold_timeout_ms: 250 })
  })

  it('keeps sticky profiles a backup does not contain and rejects invalid ones', async () => {
    const client = await fullConnected()
    const { device, config } = exportedBackup()
    const { stickyDefault, stickyProfiles: _, autoMouseLayers: __, ...tables } = config
    expect((await keyboardStore.setStickyProfile(255, { ...stickyDefault, wait_timeout_ms: 420 })).isOk()).toBe(true)
    await restoreFile({ device, config: tables })
    expect(client.stickyDefault.wait_timeout_ms).toBe(420)
    const broken = { ...stickyDefault, wait_timeout_ms: 65536 }
    expect(() => parseBackup(JSON.stringify({ device, config: { ...config, stickyDefault: broken } }))).toThrow(/sticky profile/i)
    expect(() => parseBackup(JSON.stringify({ device, config: { ...tables, behavior: { oneshot_timeout_ms: -1 } } }))).toThrow(/one-shot timeout/i)
  })

  it('restores sticky profiles within the shared key group space, freeing entries first', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_sticky_profiles: 2, key_group_pool_size: 3, max_key_group_items: 2, num_auto_mouse_layers: 1 }
    const ignoring = (...keys: StickyProfile['ignore']['keys']): StickyProfile =>
      ({ ...client.stickyDefault, ignore: { ...emptyKeyGroup(), keys } })
    const tab = { Action: { Key: { Hid: 'Tab' } } } as const
    const gone = { Action: { LayerOn: 7 } } as const
    const left = { Pos: { row: 0, col: 0 } }
    const right = { Pos: { row: 0, col: 1 } }
    client.autoMouseLayers = [autoMouse({ deactivate_except: positions(0) })]
    client.stickyProfiles = [ignoring(), ignoring(left, right)]
    await connected(client)
    const file = exportedBackup()
    file.config.stickyProfiles = [ignoring(tab, gone, left, right), ignoring(), ignoring(tab)]
    file.config.keymap[0]![0] = [{ Sticky: [{ LayerOn: 0 }, 0] }, { Sticky: [{ LayerOn: 0 }, 2] }]
    client.calls.length = 0
    const { autoMouseLayers: _, ...tables } = file.config
    const notes = await restoreFile({ ...file, config: tables })
    expect(client.stickyProfiles).toEqual([ignoring(tab, left), ignoring()])
    expect(client.calls.filter(call => call.startsWith('set_sticky_profile'))).toEqual([
      'set_sticky_profile:1',
      'set_sticky_profile:255',
      'set_sticky_profile:0',
    ])
    expect(notes).toEqual(expect.arrayContaining([
      expect.stringMatching(/shortened.*no room/i),
      expect.stringMatching(/sticky profile 2 is unavailable/i),
    ]))
    expect(notes.join(' ')).not.toMatch(/sticky profile 0/i)
  })

  it('restores auto mouse entries the keyboard has and skips unavailable layers', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, num_auto_mouse_layers: 2 }
    client.autoMouseLayers = [autoMouse(), autoMouse({ device_id: 1 })]
    await connected(client)
    const file = exportedBackup()
    const saved = autoMouse({ timeout_ms: 900, deactivate_except: { ...positions(1), builtin: { ...emptyKeyGroup().builtin, mouse: true } } })
    file.config.autoMouseLayers = [saved, autoMouse({ device_id: 1, target_layer: 9 }), autoMouse({ device_id: 2 })]
    const notes = await restoreFile(file)
    expect(client.autoMouseLayers).toEqual([saved, autoMouse({ device_id: 1 })])
    expect(notes).toEqual(expect.arrayContaining([
      expect.stringMatching(/auto mouse 1 .*unavailable layer 9/i),
      expect.stringMatching(/auto mouse slots .*skipped \(2\)/i),
    ]))
    file.config.autoMouseLayers = [autoMouse({ threshold: 0 })]
    expect(() => parseBackup(JSON.stringify(file))).toThrow(/auto mouse/i)
  })

  it('moves ignored sticky positions with their physical keys', async () => {
    const client = await fullConnected()
    const file = exportedBackup()
    file.config.stickyDefault = {
      ...file.config.stickyDefault,
      ignore: { ...emptyKeyGroup(), keys: [{ Pos: { row: 0, col: 0 } }, { Pos: { row: 0, col: 9 } }] },
    }
    const [first, second] = file.device.layout.variants[0]!.keys
    file.device.layout.variants[0]!.keys = [{ ...first!, col: 1 }, { ...second!, col: 0 }]
    const notes = await restoreFile(file)
    expect(client.stickyDefault.ignore.keys).toEqual([{ Pos: { row: 0, col: 1 } }])
    expect(notes.join(' ')).toMatch(/unmapped matrix positions/i)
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

  it('distinguishes an idle receiver disconnect from a split frame delimiter', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, dongle_profile: 3 }
    const device = connect(client)
    const chunks = [Uint8Array.of(2, 1), Uint8Array.of(0), Uint8Array.of(0)]
    device.link.recv = async () => chunks.shift()!
    await keyboardStore.initStore(device)
    const peer = connectClient.mock.calls[0]![0]
    expect(await peer.recv()).toEqual(Uint8Array.of(2, 1))
    expect(await peer.recv()).toEqual(Uint8Array.of(0))
    expect(await peer.recv()).toEqual(new Uint8Array())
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
    client.connectionStatus.ble = Array.from({ length: count }, () => ({ state: 'Inactive', bonded: false, suspended: false }))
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
        { state: 'Connected', bonded: true, suspended: false },
        { state: 'Connected', bonded: true, suspended: false },
        { state: 'Inactive', bonded: false, suspended: false },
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

  it('keeps the transport open until the queued reboot frame has been written', async () => {
    const client = new FakeClient()
    const device = connect(client)
    const events: string[] = []
    device.link.send = async () => {
      await new Promise(resolve => setTimeout(resolve, 5))
      events.push('sent')
    }
    device.link.close = async () => {
      events.push('closed')
      client.die()
    }
    await keyboardStore.initStore(device)
    expect((await keyboardStore.reboot()).isOk()).toBe(true)
    expect(events).toEqual(['sent', 'closed'])
  })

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
  it('keeps the window open when the focused macro fails validation before enqueue', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 1, macro_space_size: 2 }
    client.macros = [[{ Char: 65 }]]
    await connected(client)
    const closed = await keyboardStore.closeWindow(() => {
      void keyboardStore.setMacro(0, [{ Char: 65 }, { Char: 66 }])
    })
    expect(closed).toBe(false)
    expect(client.freed).toBe(false)
    expect(keyboardStore.syncing).toBe(false)
    expect(client.calls).not.toContain('write_macro 0')
  })

  it('relocks a previous session before exposing the keyboard', async () => {
    const client = new FakeClient()
    client.unlockKeys = [[0, 0]]
    const result = await keyboardStore.initStore(connect(client))
    expect(result.isOk()).toBe(true)
    expect(client.locked).toBe(true)
    expect(keyboardStore.status?.lockStatus.locked).toBe(true)
  })

  it.each([true, false])('relocks a lockable keyboard on disconnect (initially locked %s)', async (locked) => {
    const client = new FakeClient()
    client.locked = locked
    client.unlockKeys = [[0, 0]]
    await connected(client)
    await keyboardStore.unlockPoll()
    expect(client.locked).toBe(false)
    await keyboardStore.disconnect()
    expect(client.locked).toBe(true)
  })

  it('finishes queued writes before a deliberate disconnect', async () => {
    const client = await connected()
    const first = keyboardStore.setKey(0, 0, 0, 'Transparent')
    const second = keyboardStore.setKey(0, 0, 1, 'Transparent')
    expect(keyboardStore.writing).toBe(true)
    await keyboardStore.disconnect()
    expect(keyboardStore.writing).toBe(false)
    expect((await first).isOk()).toBe(true)
    expect((await second).isOk()).toBe(true)
    expect(client.keymap).toEqual(['Transparent', 'Transparent'])
    expect(client.freed).toBe(true)
  })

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
  it('preserves a macro calling another slot and refuses an indirect loop', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2 }
    client.macros = [[{ Tap: { TriggerMacro: 1 } }], [{ Char: 65 }]]
    client.keymap[0] = { Single: { TriggerMacro: 0 } }
    await connected(client)
    const file = exportedBackup()
    expect(await restoreFile(file)).toEqual([])
    expect(client.keymap[0]).toEqual(file.config.keymap[0]![0]![0])
    expect((await keyboardStore.setMacro(0, [...client.macros[0]!, { Delay: 10 }])).isOk()).toBe(true)
    expect((await keyboardStore.setMacro(1, [{ Tap: { TriggerMacro: 0 } }])).isErr()).toBe(true)
  })

  it('refuses to call a different live macro when its replacement cannot fit', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2, macro_space_size: 4 }
    client.macros = [[], [{ Char: 65 }]]
    await connected(client)
    const file = exportedBackup()
    file.config.macros = [[{ Tap: { TriggerMacro: 1 } }], [{ Char: 66 }, { Char: 67 }]]
    await expect(restoreFile(file)).rejects.toThrow(/macro 1 is unavailable/i)
    expect(client.calls).not.toContain('set_behavior')
  })

  it('shortens a text macro after another host edits an independent slot', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2 }
    client.macros = [[{ Char: 65 }, { Char: 66 }], []]
    await connected(client)
    client.macros[1] = [{ Char: 67 }]
    expect((await keyboardStore.setMacro(0, [{ Char: 65 }])).isOk()).toBe(true)
    expect(client.macros).toEqual([[{ Char: 65 }], [{ Char: 67 }]])
    expect(keyboardStore.config?.macros).toEqual(client.macros)
    expect(keyboardStore.macroBytes).toBe(4)
  })

  it('keeps edits from another host when both growing macros fit', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2 }
    client.macros = [[], []]
    await connected(client)
    client.macros[1] = [{ Char: 65 }]
    expect((await keyboardStore.setMacro(0, [{ Char: 66 }])).isOk()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual(client.macros)
    expect(keyboardStore.macroBytes).toBe(4)
  })

  it('keeps the original macro dependency when a remote edit frees space', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 5 }
    const call = { Tap: { TriggerMacro: 1 } } as const
    client.macros = [[call], [{ Char: 65 }, { Char: 66 }]]
    await connected(client)
    client.macros[1] = [{ Char: 67 }]
    expect((await keyboardStore.setMacro(0, [call, { Char: 68 }])).isErr()).toBe(true)
    expect(client.calls).not.toContain('write_macro 0')
    expect(keyboardStore.config?.macros).toEqual(client.macros)
  })

  it('preserves an independent deletion queued behind an oversized edit', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 4 }
    client.macros = [[{ Char: 65 }], [{ Char: 66 }]]
    await connected(client)
    const oversized = keyboardStore.setMacro(1, [{ Char: 66 }, { Char: 67 }])
    const removal = keyboardStore.setMacro(0, [])
    expect((await oversized).isErr()).toBe(true)
    expect((await removal).isOk()).toBe(true)
    expect(client.macros).toEqual([[], [{ Char: 66 }]])
    expect(keyboardStore.config?.macros).toEqual(client.macros)
  })

  it('finishes a macro needing a space refresh before disconnect', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 5 }
    client.macros = [[{ Char: 65 }, { Char: 66 }], [{ Char: 67 }]]
    await connected(client)
    client.macros[0] = []
    const write = keyboardStore.setMacro(1, [{ Char: 67 }, { Char: 68 }])
    await keyboardStore.disconnect()
    expect((await write).isOk()).toBe(true)
    expect(client.macros[1]).toEqual([{ Char: 67 }, { Char: 68 }])
  })

  it('recovers the live macro table when persistence fails after a space refresh', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 5 }
    client.macros = [[{ Char: 65 }, { Char: 66 }], [{ Char: 67 }]]
    await connected(client)
    client.macros[0] = []
    client.write_macro = async (index, ops) => {
      client.macros[index] = ops
      throw new Error('StorageFault')
    }
    expect((await keyboardStore.setMacro(1, [{ Char: 67 }, { Char: 68 }])).isErr()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual(client.macros)
    expect(keyboardStore.macroBytes).toBe(4)
  })

  it('retains a remote slot update when a local write is locked', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2 }
    client.macros = [[], []]
    await connected(client)
    client.macros[1] = [{ Char: 65 }]
    client.failSetMacro = new Error('Locked')
    expect((await keyboardStore.setMacro(0, [{ Char: 66 }])).isErr()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual(client.macros)
    expect(keyboardStore.macroBytes).toBe(3)
  })

  it('uses space freed by another connection before rejecting macro growth', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 5 }
    client.macros = [[{ Char: 65 }, { Char: 66 }], [{ Char: 67 }]]
    await connected(client)
    client.macros[0] = []
    const result = await keyboardStore.setMacro(1, [{ Char: 67 }, { Char: 68 }])
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config?.macros).toEqual(client.macros)
  })

  it('rechecks shared space when another host fills a different macro slot', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 5 }
    client.macros = [[], []]
    await connected(client)
    client.macros[1] = [{ Char: 65 }, { Char: 66 }]
    const result = await keyboardStore.setMacro(0, [{ Char: 67 }, { Char: 68 }])
    expect(result.isErr()).toBe(true)
    expect(client.calls).not.toContain('write_macro 0')
    expect(keyboardStore.macroBytes).toBe(4)
  })

  it('refuses a macro loop through a slot edited over another connection', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2 }
    client.macros = [[], []]
    await connected(client)
    client.macros[0] = [{ Tap: { TriggerMacro: 1 } }]
    const result = await keyboardStore.setMacro(1, [{ Tap: { TriggerMacro: 0 } }])
    expect(result.isErr()).toBe(true)
    expect(client.calls).not.toContain('write_macro 1')
    expect(keyboardStore.config?.macros).toEqual(client.macros)
  })

  it('requires another preview when an external edit makes a planned macro too large', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 2, macro_space_size: 4 }
    client.macros = [[], []]
    await connected(client)
    const file = exportedBackup()
    file.config.macros = [[{ Char: 65 }, { Char: 66 }]]
    const backup = parseBackup(JSON.stringify(file))
    const notes = (await keyboardStore.previewImport(backup))._unsafeUnwrap()
    client.macros[1] = [{ Char: 67 }]
    expect((await keyboardStore.importConfig(backup, notes)).isErr()).toBe(true)
    expect(client.calls).not.toContain('set_behavior')
    const updated = (await keyboardStore.previewImport(backup))._unsafeUnwrap()
    expect(updated.join(' ')).toMatch(/macro memory/)
    client.macros[1] = []
    expect((await keyboardStore.importConfig(backup, updated)).isErr()).toBe(true)
    expect(client.calls).not.toContain('set_behavior')
  })

  it('plans a restore against edits made through another connection', async () => {
    const client = new FakeClient()
    client.caps = { ...BLE_CAPS, max_macros: 1 }
    client.macros = [[{ Char: 65 }]]
    await connected(client)
    const file = exportedBackup()
    client.macros = [[{ Char: 66 }]]
    await restoreFile(file)
    expect(client.macros).toEqual(file.config.macros)
  })

  it('moves a nested call after its target to avoid a temporary loop', async () => {
    const client = new FakeClient()
    client.caps = { ...CAPS, max_macros: 2 }
    const text = [{ Char: 65 }, { Char: 66 }]
    client.macros = [text, [{ Tap: { TriggerMacro: 0 } }]]
    await connected(client)
    const file = exportedBackup()
    file.config.macros = [[{ Tap: { TriggerMacro: 1 } }], text]
    await restoreFile(file)
    expect(client.calls.filter(c => c.startsWith('write_macro'))).toEqual(['write_macro 1', 'write_macro 0'])
    expect(client.macros).toEqual(file.config.macros)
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
