import type { JsByteLink } from './core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cobsDecode, cobsEncode, connectClient, keycodeTables, probeVersion } from './core'

/// Round-trip helper: cobsEncode emits a trailing delimiter, cobsDecode wants it gone.
function roundTrip(bytes: number[]): number[] {
  const encoded = cobsEncode(new Uint8Array(bytes))
  expect(encoded[encoded.length - 1]).toBe(0)
  return [...cobsDecode(encoded.subarray(0, encoded.length - 1))]
}

describe('cobs', () => {
  it('round-trips payloads with and without zeros', () => {
    const cases: number[][] = [
      [],
      [0],
      [0, 0],
      [1, 2, 3],
      [1, 0, 2, 0, 3],
      [0, 1, 0],
      Array.from({ length: 300 }, (_, i) => i % 256),
    ]
    for (const c of cases) expect(roundTrip(c)).toEqual(c)
  })

  it('never emits a zero inside the encoded frame', () => {
    const encoded = cobsEncode(new Uint8Array([0, 5, 0, 0, 7]))
    expect([...encoded.subarray(0, encoded.length - 1)]).not.toContain(0)
  })

  it('handles a run longer than 254 bytes', () => {
    // 0xFF codes mean "254 data bytes, no implicit zero" — the branch that
    // silently corrupts payloads if the `code < 0xFF` guard is wrong.
    const long: number[] = Array.from({ length: 600 }).fill(0x41) as number[]
    expect(roundTrip(long)).toEqual(long)
  })
})

/// Reply frame: cmd LE, seq, status, then [major, minor].
function versionReply(cmd: number, major: number, minor: number): Uint8Array {
  return cobsEncode(new Uint8Array([cmd & 0xFF, cmd >> 8, 1, 0, major, minor]))
}

function fakeLink(chunks: Uint8Array[]): JsByteLink & { sent: Uint8Array[] } {
  const queue = [...chunks]
  return {
    sent: [],
    label: 'fake',
    async send(frame) { this.sent.push(frame) },
    async recv() { return queue.shift() ?? new Uint8Array(0) },
    async close() {},
  }
}

describe('probeVersion', () => {
  it('reads the version out of a single reply', async () => {
    const link = fakeLink([versionReply(0x0001, 1, 4)])
    expect(await probeVersion(link)).toEqual({ major: 1, minor: 4 })
    expect(link.sent).toHaveLength(1)
  })

  it('reassembles a reply split across chunks', async () => {
    const full = versionReply(0x0001, 2, 0)
    const link = fakeLink([full.subarray(0, 3), full.subarray(3)])
    expect(await probeVersion(link)).toEqual({ major: 2, minor: 0 })
  })

  it('skips interleaved topic pushes', async () => {
    // Topic pushes carry the CMD high bit and can land before the reply.
    const topic = cobsEncode(new Uint8Array([0x10, 0x80, 0, 0, 9, 9]))
    const link = fakeLink([topic, versionReply(0x0001, 1, 1)])
    expect(await probeVersion(link)).toEqual({ major: 1, minor: 1 })
  })

  it('throws when the link closes before a reply', async () => {
    await expect(probeVersion(fakeLink([]))).rejects.toThrow('link closed')
  })

  it('gives up on a device that opens and then never settles anything', async () => {
    // Without the watchdog either shape parks forever and the store never
    // leaves `connecting`. `stuck` is the WebHID case: sendReport itself can
    // park on a granted device that is not actually speaking rynk, so the
    // watchdog must cover the send, not just the wait for a reply.
    const never = <T>() => new Promise<T>(() => {})
    const links: JsByteLink[] = [
      { label: 'silent', async send() {}, recv: () => never(), async close() {} },
      { label: 'stuck', send: () => never(), recv: () => never(), async close() {} },
    ]
    for (const link of links) {
      await expect(probeVersion(link, 10)).rejects.toThrow('version probe timed out')
    }
  })

  it('does not consume another reply when a timed out send completes late', async () => {
    const link = fakeLink([])
    const receive = vi.spyOn(link, 'recv')
    let finish!: () => void
    link.send = () => new Promise<void>((resolve) => {
      finish = resolve
    })
    await expect(probeVersion(link, 10)).rejects.toThrow('version probe timed out')
    finish()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(receive).not.toHaveBeenCalled()
  })

  it('keeps waiting as long as the device keeps talking', async () => {
    // The window is idle time, not a cap on the whole probe: ten topic pushes
    // 20ms apart blow far past a 100ms total budget, and only then does the
    // reply land. An absolute deadline would cut this device off mid-sentence.
    const topic = cobsEncode(new Uint8Array([0x10, 0x80, 0, 0, 9, 9]))
    let calls = 0
    const chatty: JsByteLink = {
      label: 'chatty',
      async send() {},
      recv: () => new Promise((resolve) => {
        calls += 1
        const frame = calls <= 10 ? topic : versionReply(0x0001, 1, 2)
        setTimeout(resolve, 20, frame)
      }),
      async close() {},
    }
    await expect(probeVersion(chatty, 100)).resolves.toEqual({ major: 1, minor: 2 })
  })

  it('classifies both give-up paths as transport faults', async () => {
    // toKeyboardError() keys off the name; anything else lands in `unknown`.
    await expect(probeVersion(fakeLink([]))).rejects.toMatchObject({ name: 'TransportError' })
  })

  it('reports a dongle with no keyboard instead of waiting out the watchdog', async () => {
    // What a dongle answers every frame it cannot relay. Payload bytes are
    // rmk-types' frozen wire encoding of `Err(RynkError::NotReady)`: the
    // `Result` tag 0x01, then the variant index 0x01.
    const notReady = cobsEncode(new Uint8Array([0x01, 0x00, 1, 0x01, 0x01]))
    // A 10ms window: a probe that fell through to the watchdog would time out
    // rather than surface the reply the dongle already sent.
    await expect(probeVersion(fakeLink([notReady]), 10)).rejects.toThrow('NotReady')
  })

  it('names an unrecognised handshake rejection rather than guessing at it', async () => {
    const rejected = cobsEncode(new Uint8Array([0x01, 0x00, 1, 0x01, 0x07]))
    await expect(probeVersion(fakeLink([rejected]), 10)).rejects.toThrow(
      'device rejected the version handshake (error 7)',
    )
  })
})

const wasm = vi.hoisted(() => ({ default: vi.fn(), connect: vi.fn() }))
vi.mock('./wasm/rynk_wasm.js', () => ({
  ...wasm,
  all_hid_keycodes: () => [],
  hid_keycode_values: () => [],
  all_consumer_keys: () => [],
  all_system_control_keys: () => [],
}))

it('loads WASM during discovery, retries a failed load and shares initialization with the catalog', async () => {
  const link = fakeLink([])
  let reply!: (data: Uint8Array) => void
  link.recv = () => new Promise((resolve) => {
    reply = resolve
  })
  wasm.default.mockRejectedValueOnce(new Error('load failed'))
  const pending = connectClient(link)
  await vi.waitFor(() => expect(wasm.default).toHaveBeenCalledOnce())
  expect(wasm.connect).not.toHaveBeenCalled()
  reply(versionReply(1, 1, 0))
  await expect(pending).rejects.toThrow('load failed')

  let finish!: () => void
  wasm.default.mockReturnValueOnce(new Promise<void>((resolve) => {
    finish = resolve
  }))
  const retry = connectClient(fakeLink([versionReply(1, 1, 0)]))
  const catalog = keycodeTables()
  await vi.waitFor(() => expect(wasm.default).toHaveBeenCalledTimes(2))
  expect(wasm.connect).not.toHaveBeenCalled()
  finish()
  await expect(retry).resolves.toMatchObject({ major: 1, minor: 0 })
  await expect(catalog).resolves.toMatchObject({ hid: [] })
  expect(wasm.connect).toHaveBeenCalledOnce()
  expect(wasm.default).toHaveBeenCalledTimes(2)
})

describe('connecting with the core already loaded', () => {
  it('uses the real handshake bytes once and leaves the rest of the stream intact', async () => {
    await keycodeTables()
    const topic = cobsEncode(new Uint8Array([0x10, 0x80, 0, 0, 9]))
    const version = versionReply(1, 1, 2)
    const caps = cobsEncode(new Uint8Array([2, 0, 2, 0, 42]))
    const stale = cobsEncode(new Uint8Array([1, 0, 71, 0, 9, 9]))
    const chunks = [
      new Uint8Array([...stale, ...topic, ...version.subarray(0, 3)]),
      new Uint8Array([...version.subarray(3), ...caps]),
    ]
    const link = fakeLink([...chunks, topic])
    const request = cobsEncode(new Uint8Array([1, 0, 1]))
    const client = { ready: true }
    let session!: JsByteLink
    wasm.connect.mockImplementationOnce(async (peer: JsByteLink) => {
      session = peer
      await peer.send(request)
      expect(await peer.recv()).toEqual(chunks[0])
      expect(await peer.recv()).toEqual(chunks[1])
      return client
    })
    await expect(connectClient(link)).resolves.toEqual({ client, major: 1, minor: 2 })
    expect(link.sent).toEqual([request])
    await expect(session.recv()).resolves.toEqual(topic)
  })

  it('preserves the dongle rejection even if the driver reports a generic I/O failure', async () => {
    await keycodeTables()
    const rejected = cobsEncode(new Uint8Array([1, 0, 1, 1, 1]))
    wasm.connect.mockImplementationOnce(async (peer: JsByteLink) => {
      await peer.recv().catch(() => {})
      throw new Error('I/O')
    })
    await expect(connectClient(fakeLink([rejected]), { timeoutMs: 50 })).rejects.toThrow('NotReady')
  })

  it('keeps the idle watchdog armed while the capability reply is outstanding', async () => {
    await keycodeTables()
    const link = fakeLink([])
    let calls = 0
    link.recv = async () => ++calls === 1 ? versionReply(1, 1, 0) : new Promise<Uint8Array>(() => {})
    wasm.connect.mockImplementationOnce(async (peer: JsByteLink) => {
      await peer.recv()
      await peer.recv()
    })
    await expect(connectClient(link, { timeoutMs: 10 })).rejects.toMatchObject({ name: 'TransportError' })
  }, 600)
})

describe('waiting for a dongle keyboard', () => {
  const unavailable = cobsEncode(new Uint8Array([1, 0, 1, 1, 1]))
  const reply = versionReply(1, 0, 3)
  const onWaiting = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    onWaiting.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reuses the link and only resends GetVersion until a keyboard replies', async () => {
    const link = fakeLink([unavailable, unavailable, unavailable, unavailable, reply])
    const result = probeVersion(link, undefined, { onWaiting })
    await vi.advanceTimersByTimeAsync(149)
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(true)
    expect(link.sent).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(301)
    expect(link.sent).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(result).resolves.toEqual({ major: 0, minor: 3 })
    expect(link.sent).toEqual(Array.from({ length: 5 }, () => cobsEncode(new Uint8Array([1, 0, 1]))))
    expect(onWaiting.mock.calls).toEqual([[true], [false]])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('recovers the loaded driver on the same link after a receiver wakes up', async () => {
    await keycodeTables()
    const capsRejected = cobsEncode(new Uint8Array([2, 0, 2, 1, 1]))
    const link = fakeLink([unavailable, capsRejected, unavailable, reply])
    const request = cobsEncode(new Uint8Array([1, 0, 1]))
    const client = { ready: true }
    wasm.connect.mockImplementationOnce(async (peer: JsByteLink) => {
      await peer.send(request)
      await peer.recv().catch(() => {})
      throw new Error('I/O')
    }).mockResolvedValueOnce(client)
    const result = connectClient(link, { onWaiting })
    await vi.advanceTimersByTimeAsync(149)
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(true)
    expect(link.sent).toEqual([request])
    await vi.advanceTimersByTimeAsync(301)
    await expect(result).resolves.toEqual({ client, major: 0, minor: 3 })
    expect(link.sent).toEqual([request, request, request])
    expect(wasm.connect).toHaveBeenLastCalledWith(link)
    expect(onWaiting.mock.calls).toEqual([[true], [false]])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels the loaded driver before its first reply', async () => {
    await keycodeTables()
    const link = fakeLink([])
    link.recv = () => new Promise(() => {})
    wasm.connect.mockImplementationOnce((peer: JsByteLink) => peer.recv())
    const controller = new AbortController()
    const result = connectClient(link, { signal: controller.signal, onWaiting })
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(onWaiting).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores a stale NotReady from another request', async () => {
    const stale = cobsEncode(new Uint8Array([1, 0, 2, 1, 1]))
    const link = fakeLink([stale, reply])
    await expect(probeVersion(link, undefined, { onWaiting })).resolves.toEqual({ major: 0, minor: 3 })
    expect(onWaiting).not.toHaveBeenCalled()
    expect(link.sent).toHaveLength(1)
  })

  it('gives up after eight seconds even if the last read stalls', async () => {
    const link = fakeLink([])
    link.recv = () => link.sent.length <= 16 ? Promise.resolve(unavailable) : new Promise(() => {})
    const failure = expect(probeVersion(link, undefined, { onWaiting })).rejects.toThrow('NotReady')
    await vi.advanceTimersByTimeAsync(7_999)
    expect(onWaiting).toHaveBeenCalledExactlyOnceWith(true)
    await vi.advanceTimersByTimeAsync(1)
    await failure
    expect(vi.getTimerCount()).toBe(0)
    expect(onWaiting).toHaveBeenLastCalledWith(false)
  })

  it.each([50, 200])('cancels during a delay or stalled read at %i ms', async (time) => {
    const link = fakeLink([unavailable])
    const recv = link.recv
    link.recv = () => link.sent.length === 1 ? recv() : new Promise(() => {})
    const controller = new AbortController()
    const failure = expect(probeVersion(link, undefined, { signal: controller.signal, onWaiting }))
      .rejects
      .toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(time)
    controller.abort()
    await failure
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(link.sent).toHaveLength(time === 50 ? 1 : 2)
  })

  it('stops when a waiting receiver is unplugged', async () => {
    const link = fakeLink([unavailable])
    const failure = expect(probeVersion(link, undefined, { onWaiting })).rejects.toThrow('link closed')
    await vi.advanceTimersByTimeAsync(150)
    await failure
    expect(link.sent).toHaveLength(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('never retries other rejections or an unrelated transport error', async () => {
    const link = fakeLink([cobsEncode(new Uint8Array([1, 0, 1, 1, 7])), reply])
    await expect(probeVersion(link, undefined, { onWaiting })).rejects.toThrow('error 7')
    link.recv = async () => {
      throw new Error('NotReady')
    }
    await expect(probeVersion(link, undefined, { onWaiting })).rejects.toThrow('NotReady')
    expect(onWaiting).not.toHaveBeenCalled()
    expect(link.sent).toHaveLength(2)
  })
})
