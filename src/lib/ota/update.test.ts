import type { JsByteLink } from '../../rynk'
import type { Image, Release } from './package'
import type { OtaTransport, Progress } from './update'
import { describe, expect, it, vi } from 'vitest'
import { cobsDecode, cobsEncode } from '../../rynk/core'
import { crc32 } from './package'
import { upgrade } from './update'
import { Wire } from './wire'

function varint(value: number): number[] {
  return value < 128 ? [value] : [128 | (value % 128), ...varint(Math.floor(value / 128))]
}

function bytes(hex: string) {
  return Uint8Array.from(hex.split(' '), b => Number.parseInt(b, 16))
}

describe('rynk 0.5 frames', () => {
  it('matches the firmware snapshots, ignores topic notifications and joins fragments', async () => {
    const send = vi.fn(async (_frame: Uint8Array) => {})
    const fragments = [
      bytes('03 06 80 05 01 01 01 55 00 02 01'),
      bytes('02 01 01 02 05 00 02 02 02 02 0e 01 02 03 04 05 06 07 08 01 09 0a 0b 01 03 01 0c 09 0d 0e 01 03 0f 10 11 01 00'),
      bytes('02 0a 02 03 21 01 02 03 04 05 03 52 4d 4b 0c 52 4d 4b 20 4b 65 79 62 6f 61 72 64 09 72 79 6e 6b 3a 30 30 30 31 00'),
      bytes('02 06 02 04 02 01 07 02 02 01 02 03 04 00'),
    ]
    const link = { send, label: 'test', recv: async () => fragments.shift()!, close: async () => {} }
    const wire = new Wire(link)
    expect(await wire.identify()).toMatchObject({ rows: 2, cols: 3, roles: 13, name: 'RMK Keyboard' })
    expect(await wire.status()).toEqual({ locked: true, keys: [[1, 2], [3, 4]] })
    expect(send.mock.calls[1]![0]).toEqual(bytes('02 01 02 01 00'))
    const start = new Wire({ ...link, recv: async () => bytes('04 02 0a 01 01 01 00') })
    await start.command('start', 1024, 1, 42)
    expect(send).toHaveBeenLastCalledWith(bytes('04 02 0a 01 05 01 80 08 2a 00'))
  })

  it('carries compressed records over several writes and waits for each offset', async () => {
    const sent: Uint8Array[] = []
    const queue: Uint8Array[] = []
    const link: JsByteLink = {
      label: 'test',
      send: async (frame) => {
        const packet = cobsDecode(frame.subarray(0, -1))
        sent.push(packet.subarray(3))
        queue.push(cobsEncode(Uint8Array.of(2, 10, packet[2]!, 0, ...varint(sent.length === 3 ? 160 : 16))))
      },
      recv: async () => queue.shift()!,
      close: async () => {},
    }
    const ack = vi.fn()
    await new Wire(link).write(new Uint8Array(160), [
      { baseCrc: 42, offset: 0, len: 16, data: Uint8Array.of(1, 2) },
      { baseCrc: 42, offset: 16, len: 0, part: 0, data: new Uint8Array(216) },
      { baseCrc: 42, offset: 16, len: 144, part: 216, data: Uint8Array.of(9) },
    ], 448, ack)
    expect(sent[0]).toEqual(bytes('04 2a 00 10 00 02 01 02'))
    expect(sent[1]!.slice(0, 8)).toEqual(bytes('04 2a 10 00 01 00 d8 01'))
    expect(sent[2]).toEqual(bytes('04 2a 10 90 01 01 d8 01 01 09'))
    expect(ack.mock.calls).toEqual([[16], [16], [160]])
  })
})

function fixture() {
  const key = new Uint8Array(32).fill(3)
  const images = (role: number, slot: number): Image => {
    const target = new Uint8Array(20)
    target.set([role, slot], 16)
    // Keep this fixture incompressible to test the plain full-image fallback.
    let seed = role * 2 + slot
    const signed = Uint8Array.from({ length: 464 * 10 + 16 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed >>> 24
    })
    const raw = signed.subarray(0, -128)
    return { signed, raw, target, crc32: crc32(raw) }
  }
  const release: Release = { name: 'Test', key, roles: [[images(0, 0), images(0, 1)], [images(1, 0), images(1, 1)]] }
  const live = release.roles.map(([image]) => ({ ...image, crc32: 0, key }))
  const events: Progress[] = []
  const commands: string[] = []
  const state = { serial: 'rynk:123456', locked: true, capacity: 65536, wrongOffset: false, dropFinish: false, peak: 0, old: false, wait: false }
  const queue: Uint8Array[] = []
  let grant = false
  let target = 0
  let received: number[] = []
  const send = async (frame: Uint8Array) => {
    if (frame.length === 1) return
    const data = cobsDecode(frame.subarray(0, -1))
    const [cmd, hi, seq] = data
    const payload = data.slice(3)
    const reply = (...bytes: number[]) => queue.push(cobsEncode(Uint8Array.of(cmd!, hi!, seq!, ...bytes)))
    switch (cmd! + hi! * 256) {
      case 1:
        reply(0, 0, state.old ? 4 : 5)
        break
      case 2:
        reply(0, 1, 2, 9, 0, 0, 0, 0, 128, 2, 1, 2, 3, 4, 0, 0, 1, 1, 1, 2, 3, 0, 255, 3, 9, 2, 1)
        break
      case 10:
        reply(0, 1, 2, 3, 4, 5, 0, 4, 84, 101, 115, 116, state.serial.length, ...new TextEncoder().encode(state.serial))
        break
      case 6:
        reply(0, +state.locked, 0, 1, 1, 1, 8)
        break
      case 7:
        commands.push('unlock')
        state.locked = false
        reply(0, 0, 0, 0, 1, 1, 8)
        break
      case 8:
        commands.push('lock')
        state.locked = true
        reply(0)
        break
      case 0x802:
        reply(0, 4, 0, 0, 0, Number(events[events.length - 1]?.stage === 'authorize'))
        break
      case 0xA03: {
        const current = live[payload[0]!]!
        if (state.wait) {
          state.wait = false
          reply(1, 1)
        }
        else {
          reply(0, ...current.target, ...current.key, ...varint(current.crc32), ...varint(state.capacity))
        }
        break
      }
      case 0xA02: {
        const image = release.roles[target]![1]
        switch (payload[0]) {
          case 0: {
            target = payload[1]!
            commands.push(`start${target}`)
            const next = release.roles[target]![1].signed
            expect(payload).toEqual(Uint8Array.of(0, target, ...varint(next.length), ...varint(crc32(next))))
            grant = !grant
            if (grant) reply(1, 7)
            else reply(0, 0)
            received = []
            break
          }
          case 1: {
            expect(state.locked).toBe(false)
            const offset = received.length
            const count = Math.min(image.signed.length - offset, target ? 448 : 464)
            expect(payload).toEqual(Uint8Array.of(1, ...varint(offset), ...varint(count), ...image.signed.subarray(offset, offset + count)))
            received.push(...image.signed.slice(offset, offset + count))
            reply(0, ...varint(received.length + Number(state.wrongOffset)))
            state.peak = Math.max(state.peak, queue.length)
            break
          }
          case 2:
            commands.push(`finish${target}`)
            expect(received).toEqual([...image.signed])
            live[target] = { ...image, key }
            if (target === 0) state.locked = true
            else state.wait = true
            if (!state.dropFinish) reply(0, ...varint(image.signed.length))
            break
          case 3:
            commands.push('abort')
            reply(0, 0)
            break
          default: throw new Error('Unexpected firmware request')
        }
        break
      }
      default: throw new Error('Unexpected command')
    }
  }
  const transport: OtaTransport = {
    kind: 'ble',
    label: 'Test',
    id: 'test',
    connect: async () => ({ link: { label: 'Test', send, recv: async () => queue.shift() ?? new Uint8Array(0), close: async () => {} } }),
  }
  const run = (signal?: AbortSignal) => upgrade(release, p => events.push(p), { transport, signal })
  return { events, run, live, commands, state, transport, release, key }
}

describe('single package', () => {
  it('plans both halves, physically authorizes each, confirms the peer before the main role, and skips a repeat', async () => {
    const { run, commands, state, events } = fixture()
    await run()
    expect(state).toMatchObject({ locked: true, peak: 8 })
    expect(commands).toEqual(['unlock', 'start1', 'start1', 'finish1', 'lock', 'unlock', 'start0', 'start0', 'finish0'])
    expect(events.filter(e => e.stage === 'authorize').map(e => e.role)).toEqual([1, 0])
    commands.length = 0
    await run()
    expect(commands).toEqual([])
    expect(events.slice(-3).map(e => e.stage)).toEqual(['current', 'current', 'complete'])
  })

  it('rejects an unknown signer on the last preflight before any physical unlock', async () => {
    const { run, live, commands } = fixture()
    live[0]!.key = new Uint8Array(32)
    await expect(run()).rejects.toThrow(/signing key/)
    expect(commands).toEqual([])
  })

  it('rejects incompatible protocol and capacity', async () => {
    const { run, state, commands } = fixture()
    state.old = true
    await expect(run()).rejects.toThrow(/0.5/)
    state.old = false
    state.capacity = 2048
    await expect(run()).rejects.toThrow(/large/)
    expect(commands).toEqual([])
  })

  it('aborts and relocks on an incorrect offset', async () => {
    const { run, state, commands } = fixture()
    state.wrongOffset = true
    await expect(run()).rejects.toThrow(/offset/)
    expect(commands.slice(-2)).toEqual(['abort', 'lock'])
    expect(state.locked).toBe(true)
  })

  it('never retries Finish after an ambiguous disconnect', async () => {
    const { run, state, commands, events } = fixture()
    state.dropFinish = true
    await expect(run()).rejects.toThrow(/disconnected/)
    expect(commands.filter(s => s.startsWith('finish'))).toEqual(['finish1'])
    expect(events.some(e => e.stage === 'complete')).toBe(false)
  })

  it('cancels after the first write, drops the session and relocks before retry', async () => {
    const { release, transport, commands, events, state } = fixture()
    const job = new AbortController()
    await expect(upgrade(release, (event) => {
      events.push(event)
      if (event.stage === 'sending' && event.sent) job.abort()
    }, { transport, signal: job.signal })).rejects.toThrow()
    expect(commands).toEqual(['unlock', 'start1', 'start1', 'abort', 'lock'])
    expect(state.locked).toBe(true)
  })

  it('never switches to a same-name BLE id while waiting for the selected keyboard to restart', async () => {
    const { release, transport, events, key, live } = fixture()
    live[1] = { ...release.roles[1]![1], key }
    const same = { ...transport, connect: vi.fn(transport.connect)
      .mockImplementationOnce(transport.connect)
      .mockRejectedValueOnce(new Error('Device rebooting')) }
    const other = { ...transport, id: 'unrelated', connect: vi.fn(transport.connect) }
    const discover = vi.fn(async () => [other]).mockResolvedValueOnce([same])
    await upgrade(release, event => events.push(event), { discover })
    expect(discover).toHaveBeenCalledOnce()
    expect(same.connect).toHaveBeenCalledTimes(3)
    expect(other.connect).not.toHaveBeenCalled()
  })

  it('uses the same USB device after re-enumeration and skips a confirmed peripheral', async () => {
    const { release, transport, commands, events, key, live } = fixture()
    live[1] = { ...release.roles[1]![1], key }
    const usb: OtaTransport = { ...transport, kind: 'usb', reconnectKey: 'stable' }
    const same = { ...usb, id: 'new', connect: vi.fn(usb.connect) }
    const other = { ...usb, id: 'other', reconnectKey: 'unrelated', connect: vi.fn(usb.connect) }
    const discover = vi.fn(async () => [same, other])
      .mockResolvedValueOnce([same, { ...other, reconnectKey: 'stable' }])
    await upgrade(release, event => events.push(event), { transport: usb, discover })
    expect(discover).toHaveBeenCalledTimes(2)
    expect(commands).toEqual(['unlock', 'start0', 'start0', 'finish0'])
    expect(same.connect).toHaveBeenCalledOnce()
    expect(other.connect).not.toHaveBeenCalled()
  })

  it.each(['usb', 'hid'] as const)('identifies a replacement %s handle by Rynk serial and rejects a different keyboard', async (kind) => {
    const { release, transport, events, state, key, live } = fixture()
    live[1] = { ...release.roles[1]![1], key }
    const original = { ...transport, kind }
    const serial = state.serial
    const candidate = (id: string) => ({ ...original, id, connect: vi.fn(async () => {
      state.serial = id
      return transport.connect()
    }) })
    const other = candidate('rynk:777777')
    const same = candidate(serial)
    const discover = vi.fn(async () => [same])
      .mockResolvedValueOnce([other, same])
      .mockResolvedValueOnce([other])
    await upgrade(release, event => events.push(event), { transport: original, discover })
    expect(discover).toHaveBeenCalledTimes(3)
    expect(other.connect).toHaveBeenCalledOnce()
    expect(same.connect).toHaveBeenCalledOnce()
  })

  it('does not probe a replacement handle if the original firmware has a default serial', async () => {
    const { release, transport, events, state, key, live } = fixture()
    live[1] = { ...release.roles[1]![1], key }
    state.serial = 'rynk:RMK'
    const original: OtaTransport = { ...transport, kind: 'hid' }
    const other = { ...original, id: 'new', connect: vi.fn(original.connect) }
    const discover = vi.fn(async () => [original]).mockResolvedValueOnce([other])
    await upgrade(release, event => events.push(event), { transport: original, discover })
    expect(discover).toHaveBeenCalledTimes(2)
    expect(other.connect).not.toHaveBeenCalled()
  })

  it('rejects ambiguous names without opening a session', async () => {
    const { release, transport } = fixture()
    const connect = vi.spyOn(transport, 'connect')
    await expect(upgrade(release, vi.fn(), { discover: async () => [transport, transport] })).rejects.toThrow(/exactly one/)
    expect(connect).not.toHaveBeenCalled()
  })
})
