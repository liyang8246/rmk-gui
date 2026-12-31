import type { ChildProcess } from 'node:child_process'
import type net from 'node:net'
import type { AutoMouseLayer, StickyProfile } from '../src/rynk'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { parseBackup } from '../src/lib/backup'
import { activeOutput } from '../src/lib/device'
import { fromSteps } from '../src/lib/macro-editor'
import { cobsDecode, keycodeTables } from '../src/rynk/core'
import { keyboardStore } from '../src/stores'
import { dial, socketLink, spawnQemu } from './harness'

/// The full store pipeline — validation, serialization, the request chain,
/// optimistic state and the topic pump — against the real fixture firmware.
/// The raw protocol surface is smoke.test.ts's job; here every assertion goes
/// through keyboardStore, the way the UI does it.

const WASM = readFileSync(new URL('../src/rynk/wasm/rynk_wasm_bg.wasm', import.meta.url))

let qemu: ChildProcess
let sock: net.Socket
let initialTransfers: number[][]

// A write can contain a leading sync delimiter or several COBS frames.
function commandsIn(packet: Uint8Array) {
  const commands: number[] = []
  let start = 0
  for (const [end, byte] of packet.entries()) {
    if (byte !== 0) continue
    if (start < end) {
      const frame = cobsDecode(packet.subarray(start, end))
      commands.push(frame[0]! | (frame[1]! << 8))
    }
    start = end + 1
  }
  return commands
}

/// Deep copy that reads through the store's $state proxies.
function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

beforeAll(async () => {
  // The store loads the wasm with no explicit bytes, which Node's fetch cannot
  // serve from a file: URL — initialising the module here first makes the
  // store's own init a no-op reuse of the same instance.
  await keycodeTables(WASM)
  const fixture = await spawnQemu()
  qemu = fixture.qemu
  sock = await dial(fixture.port, 30_000)
  const link = socketLink(sock)
  const sends = vi.spyOn(link, 'send')
  const result = await keyboardStore.initStore({ link, label: 'qemu' })
  initialTransfers = sends.mock.calls.map(([packet]) => commandsIn(packet))
  sends.mockRestore()
  expect(result.isOk()).toBe(true)
})

it('uses the loaded driver handshake for the displayed protocol version', () => {
  const initialCommands = initialTransfers.flat()
  expect(initialCommands.filter(cmd => cmd === 0x0001)).toHaveLength(1)
  expect(initialCommands.filter(cmd => cmd === 0x0002)).toHaveLength(1)
  expect(keyboardStore.device?.version).toEqual({ major: 0, minor: 4 })
})

it('pages the fixture keymap during initialization', () => {
  expect(initialTransfers.flat().filter(cmd => cmd === 0x0107).length).toBeGreaterThan(1)
})

afterAll(async () => {
  await keyboardStore.resetStore()
  sock?.destroy()
  qemu?.kill('SIGTERM')
})

it('connects and lands the whole fixture config in the store', () => {
  expect(keyboardStore.connection?.phase).toBe('connected')

  const caps = keyboardStore.device!.capabilities
  expect(caps.num_rows).toBe(4)
  expect(caps.num_cols).toBe(12)
  expect(caps.num_layers).toBe(2)
  expect(caps.num_encoders).toBe(2)

  const config = keyboardStore.config!
  // Known fixture values from qemu/src/main.rs.
  expect(config.keymap[0]![0]![0]).toEqual({ Single: { Key: { Hid: 'Q' } } })
  expect(config.keymap[0]![3]![8]).toEqual({ Single: { LayerOn: 1 } })
  expect(config.keymap[1]![0]![0]).toBe('Transparent')
  expect(config.encoders[0]![0]).toEqual({
    clockwise: { Single: { Key: { Hid: 'AudioVolUp' } } },
    counter_clockwise: { Single: { Key: { Hid: 'AudioVolDown' } } },
  })
  expect(config.forks[0]!.trigger).toEqual({ Single: { Key: { Hid: 'A' } } })
  // Tables come padded to capacity on this firmware.
  expect(config.combos).toHaveLength(caps.max_combos)
  expect(config.morses).toHaveLength(caps.max_morses)
  expect(config.forks).toHaveLength(caps.max_forks)
  expect(config.macros).toHaveLength(caps.max_macros)
  expect(config.defaultLayer).toBe(0)

  const status = keyboardStore.status!
  expect(status.lockStatus.locked).toBe(false)
})

it('streams the fixture topics into the status', async () => {
  // test_topics publishes wpm/layer/led/sleep on a 200ms cadence.
  await vi.waitFor(() => {
    expect(keyboardStore.status!.wpm).toBeGreaterThan(0)
    expect(activeOutput(keyboardStore.status)).toBe('Usb')
  }, { timeout: 5_000 })
})

it('writes a key and restores it', async () => {
  expect((await keyboardStore.setKey(0, 0, 0, 'Transparent')).isOk()).toBe(true)
  expect(keyboardStore.config!.keymap[0]![0]![0]).toBe('Transparent')
  expect((await keyboardStore.setKey(0, 0, 0, { Single: { Key: { Hid: 'Q' } } })).isOk()).toBe(true)
})

it('rejects a key outside the matrix without touching the device', async () => {
  const result = await keyboardStore.setKey(0, 9, 0, 'Transparent')
  expect(result._unsafeUnwrapErr().type).toBe('invalid')
})

it('writes a combo and clears it', async () => {
  const combo = {
    actions: [
      { Single: { Key: { Hid: 'J' } } },
      { Single: { Key: { Hid: 'K' } } },
    ],
    output: { Single: { Key: { Hid: 'Escape' } } },
    layer: undefined,
  }
  expect((await keyboardStore.setCombo(0, combo)).isOk()).toBe(true)
  expect(keyboardStore.config!.combos[0]).toEqual(combo)
  expect((await keyboardStore.setCombo(0, { actions: [], output: 'No', layer: undefined })).isOk()).toBe(true)
})

it('writes a morse key and clears it', async () => {
  const original = snapshot(keyboardStore.config!.morses[0]!)
  const morse = {
    profile: { ...original.profile, hold_timeout_ms: 180 },
    actions: [[0b10, { Key: { Hid: 'A' } }]] as [number, { Key: { Hid: 'A' } }][],
  }
  expect((await keyboardStore.setMorse(0, morse)).isOk()).toBe(true)
  expect(keyboardStore.config!.morses[0]).toEqual(morse)
  expect((await keyboardStore.setMorse(0, original)).isOk()).toBe(true)
})

it('rewrites the fixture fork and restores it', async () => {
  const original = snapshot(keyboardStore.config!.forks[0]!)
  const swapped = {
    ...original,
    negative_output: 'Transparent' as const,
    positive_output: original.negative_output,
    layers: 1,
  }
  expect((await keyboardStore.setFork(0, swapped)).isOk()).toBe(true)
  expect(keyboardStore.config!.forks[0]).toEqual(swapped)
  expect((await keyboardStore.setFork(0, original)).isOk()).toBe(true)
})

it('writes an encoder direction and restores it', async () => {
  const original = snapshot(keyboardStore.config!.encoders[0]![0]!)
  const swapped = { clockwise: original.counter_clockwise, counter_clockwise: original.clockwise }
  expect((await keyboardStore.setEncoder(0, 0, swapped)).isOk()).toBe(true)
  expect(keyboardStore.config!.encoders[0]![0]).toEqual(swapped)
  expect((await keyboardStore.setEncoder(0, 0, original)).isOk()).toBe(true)
})

it('moves the default layer and back', async () => {
  expect((await keyboardStore.setDefaultLayer(1)).isOk()).toBe(true)
  expect(keyboardStore.config!.defaultLayer).toBe(1)
  expect((await keyboardStore.setDefaultLayer(0)).isOk()).toBe(true)
})

it('writes the behavior timing and restores it', async () => {
  const original = snapshot(keyboardStore.config!.behavior)
  const next = { ...original, combo_timeout_ms: 66 }
  expect((await keyboardStore.setBehavior(next)).isOk()).toBe(true)
  expect(keyboardStore.config!.behavior.combo_timeout_ms).toBe(66)
  expect((await keyboardStore.setBehavior(original)).isOk()).toBe(true)
})

it('edits an auto mouse entry and rejects values the firmware refuses', async () => {
  const { autoMouseLayers: [original, other], stickyDefault } = snapshot(keyboardStore.config!)
  expect(keyboardStore.device!.capabilities.num_auto_mouse_layers).toBe(2)
  expect(original).toMatchObject({ target_layer: 1, timeout_ms: 500, threshold: 1, deactivate_except: { builtin: { mouse: true }, keys: [] } })
  expect(original!.device_id ?? null).toBeNull()
  expect(other).toMatchObject({ device_id: 1, target_layer: 1, timeout_ms: 600, threshold: 3 })
  const next: AutoMouseLayer = {
    device_id: 7,
    target_layer: 0,
    timeout_ms: 70_000,
    threshold: 300,
    deactivate_on_key: true,
    deactivate_except: { builtin: { ...original!.deactivate_except.builtin, modifier: true }, keys: [{ Action: { Key: { Hid: 'Tab' } } }, { Pos: { row: 1, col: 2 } }] },
    reset_timeout_on_key: true,
  }
  expect((await keyboardStore.setAutoMouseLayer(0, next)).isOk()).toBe(true)
  const live = (await keyboardStore.exportConfig())._unsafeUnwrap()
  expect(live.autoMouseLayers).toEqual([next, other])
  expect(live.stickyDefault).toEqual(stickyDefault)
  for (const patch of [{ target_layer: 2 }, { timeout_ms: 0 }, { threshold: 0 }])
    expect((await keyboardStore.setAutoMouseLayer(0, { ...next, ...patch }))._unsafeUnwrapErr()).toMatchObject({ type: 'rynk', code: 'Invalid' })
  expect((await keyboardStore.exportConfig())._unsafeUnwrap().autoMouseLayers).toEqual([next, other])
  expect((await keyboardStore.setAutoMouseLayer(0, original!)).isOk()).toBe(true)
})

it('edits every sticky profile without touching the others', async () => {
  const { stickyDefault, stickyProfiles } = snapshot(keyboardStore.config!)
  const caps = keyboardStore.device!.capabilities
  expect(stickyProfiles).toHaveLength(caps.max_sticky_profiles)
  for (const [id, original] of [[255, stickyDefault], ...stickyProfiles.entries()] as [number, StickyProfile][]) {
    const next: StickyProfile = {
      release_on: { key: 'BeforePress', layer_change: true },
      ignore: {
        builtin: { ...original.ignore.builtin, modifier: true, left_hand: true },
        keys: [{ Action: { Key: { Hid: 'Tab' } } }, { Pos: { row: 1, col: 2 } }],
      },
      wait_timeout_ms: 0,
      hold_timeout_ms: 640,
    }
    expect((await keyboardStore.setStickyProfile(id, next)).isOk()).toBe(true)
    const live = (await keyboardStore.exportConfig())._unsafeUnwrap()
    expect(live.stickyDefault).toEqual(id === 255 ? next : stickyDefault)
    expect(live.stickyProfiles).toEqual(stickyProfiles.map((profile, i) => i === id ? next : profile))
    expect((await keyboardStore.setStickyProfile(id, original)).isOk()).toBe(true)
  }
})

it('loads native macro slots and respects read-only firmware', async () => {
  const caps = keyboardStore.device!.capabilities
  expect(caps.max_macros).toBeGreaterThan(0)
  const original = snapshot(keyboardStore.config!.macros[0]!)
  const ops = fromSteps([{ kind: 'text', value: 'hi' }])
  const result = await keyboardStore.setMacro(0, ops)
  if (!caps.macros_writable) {
    expect(result.isErr()).toBe(true)
    expect(keyboardStore.config!.macros[0]).toEqual(original)
  }
  else {
    expect(result.isOk()).toBe(true)
    expect(keyboardStore.config!.macros[0]).toEqual(ops)
    expect((await keyboardStore.setMacro(0, original)).isOk()).toBe(true)
  }
})

it('polls the matrix state on demand', async () => {
  const read = keyboardStore.openMatrixTester()
  const result = await read()
  expect(result._unsafeUnwrap()?.pressed_bitmap.every(b => b === 0)).toBe(true)
})

it('keeps the lock gate open on the insecure fixture', async () => {
  // lock() is a no-op on a firmware built without unlock keys; the store
  // re-reads the status rather than assuming the command latched.
  expect((await keyboardStore.lock()).isOk()).toBe(true)
  expect(keyboardStore.status!.lockStatus.locked).toBe(false)
  const poll = await keyboardStore.unlockPoll()
  expect(poll._unsafeUnwrap().locked).toBe(false)
})

it('reads back shorter and longer backups on the two-layer firmware', async () => {
  const device = { layout: keyboardStore.device!.layout }
  const original = parseBackup(JSON.stringify({ device, config: keyboardStore.config }))
  const x = { Single: { Key: { Hid: 'X' } } } as const
  try {
    expect((await keyboardStore.setKey(1, 0, 0, x)).isOk()).toBe(true)
    expect((await keyboardStore.setEncoder(0, 1, { clockwise: x, counter_clockwise: x })).isOk()).toBe(true)
    const shorter = snapshot(original)
    shorter.config.keymap.pop()
    const keys = shorter.layout!.variants[0]!.keys
    const first = keys.find(k => k.row === 0 && k.col === 0)!
    const second = keys.find(k => k.row === 0 && k.col === 1)!
    first.col = 1
    second.col = 0
    shorter.config.keymap[0]![0]![0] = x
    const y = { Single: { Key: { Hid: 'Y' } } } as const
    shorter.config.keymap[0]![0]![1] = y
    for (const turns of shorter.config.encoders) turns.pop()
    expect((await keyboardStore.importConfig(shorter)).isOk()).toBe(true)
    expect(keyboardStore.config!.keymap[0]![0]!.slice(0, 2)).toEqual([y, x])
    expect(keyboardStore.config!.keymap[1]!.flat().every(key => key === 'Transparent')).toBe(true)
    expect(keyboardStore.config!.encoders.map(turns => turns[1])).toEqual([
      { clockwise: 'No', counter_clockwise: 'No' }, { clockwise: 'No', counter_clockwise: 'No' },
    ])

    const longer = snapshot(original)
    longer.config.keymap.push(snapshot(longer.config.keymap[0]!))
    longer.config.keymap[0]![0]![1] = { TapHold: [x.Single, { LayerOn: 2 }, 255] }
    longer.config.defaultLayer = 2
    for (const turns of longer.config.encoders) turns.push({ clockwise: x, counter_clockwise: x })
    longer.config.encoders[0]![1] = { clockwise: x, counter_clockwise: { Single: { LayerToggle: 2 } } }
    expect((await keyboardStore.importConfig(longer)).isOk()).toBe(true)
    expect(keyboardStore.config!.keymap).toHaveLength(2)
    expect(keyboardStore.config!.keymap[0]![0]![1]).toEqual({ TapHold: [x.Single, 'No', 255] })
    expect(keyboardStore.config!.defaultLayer).toBe(0)
    expect(keyboardStore.config!.encoders[0]).toEqual([original.config.encoders[0]![0], { clockwise: x, counter_clockwise: 'No' }])
  }
  finally {
    expect((await keyboardStore.importConfig(original)).isOk()).toBe(true)
  }
})

it('rejects an unknown nested action before any restore writes', async () => {
  const config = snapshot(keyboardStore.config!)
  const combo = { actions: [{ Single: { Key: { Hid: 'X' } } }], output: { Single: { KeyboardControl: 'OutputUsb' } } }
  const backup = parseBackup(JSON.stringify({ device: keyboardStore.device, config: { ...config, combos: [combo] } }))
  const writes = vi.spyOn(sock, 'write')
  try {
    const result = await keyboardStore.importConfig(backup)
    expect(result._unsafeUnwrapErr().type).toBe('invalid')
    const commands = writes.mock.calls.flatMap(([packet]) => commandsIn(packet as Uint8Array))
    expect(commands).not.toContain(0x0602) // SetBehaviorConfig is the first restore write.
  }
  finally {
    writes.mockRestore()
  }
})

it('sends only GetLayout when the physical mapping differs on the same matrix', async () => {
  const alien = parseBackup(JSON.stringify({ device: keyboardStore.device, config: keyboardStore.config }))
  alien.layout!.variants[0]!.keys[0]!.rect.x++
  const writes = vi.spyOn(sock, 'write')
  try {
    const result = await keyboardStore.importConfig(alien)
    expect(result._unsafeUnwrapErr()).toMatchObject({ type: 'invalid', cause: expect.stringMatching(/layout/i) })
    const commands = writes.mock.calls.flatMap(([packet]) => commandsIn(packet as Uint8Array))
    expect(new Set(commands)).toEqual(new Set([0x0009]))
  }
  finally {
    writes.mockRestore()
  }
})

it('disconnects cleanly', async () => {
  await keyboardStore.disconnect()
  expect(keyboardStore.connection?.phase).toBe('disconnected')
  expect(keyboardStore.config).toBeNull()
  expect(keyboardStore.status).toBeNull()
})
