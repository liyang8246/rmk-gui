import type { ConnectionStatus, ProtocolVersion } from './wasm/rynk_wasm.js'
import { transportError, withDeadline } from './deadline'

export interface JsByteLink {
  send: (frame: Uint8Array) => Promise<void>
  recv: () => Promise<Uint8Array>
  close: () => Promise<void>
  readonly label: string
}

const GET_VERSION = 0x0001
const PROBE_SEQ = 1

// Replies start with the little-endian command (u16) and sequence byte.
const RYNK_HEADER_SIZE = 3
// Postcard encodes Err followed by the RynkError variant index.
const RESULT_OK = 0
const RESULT_ERR = 1
const RYNK_ERROR_NOT_READY = 1

// The timeout measures silence and resets on each reply.
const PROBE_TIMEOUT_MS = 5_000
// A reset receiver can enumerate before the keyboard's six-second BLE timeout expires.
const KEYBOARD_WAIT_MS = 8_000

interface HandshakeOptions {
  signal?: AbortSignal
  onWaiting?: (waiting: boolean) => void
}

// COBS prefixes each zero-free run with its length plus one.
export function cobsEncode(data: Uint8Array): Uint8Array {
  const len = data.length
  const out = new Uint8Array(len + Math.floor(len / 254) + 2)
  let codeIdx = 0
  let writeIdx = 1
  let code = 1
  for (let i = 0; i < len; i++) {
    const b = data[i]!
    if (b === 0) {
      out[codeIdx] = code
      codeIdx = writeIdx++
      code = 1
    }
    else {
      out[writeIdx++] = b
      // A full 0xFF block closes with no implicit zero; decode mirrors this.
      if (++code === 0xFF) {
        out[codeIdx] = code
        codeIdx = writeIdx++
        code = 1
      }
    }
  }
  out[codeIdx] = code
  out[writeIdx++] = 0
  return out.subarray(0, writeIdx)
}

// Exclude the delimiter to avoid appending a spurious zero.
export function cobsDecode(frame: Uint8Array): Uint8Array {
  const len = frame.length
  const out = new Uint8Array(len)
  let i = 0
  let w = 0
  while (i < len) {
    const code = frame[i++]!
    if (code === 0) break
    const end = Math.min(i + code - 1, len)
    while (i < end) out[w++] = frame[i++]!
    if (code < 0xFF && i < len) out[w++] = 0
  }
  return out.subarray(0, w)
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const c = new Uint8Array(a.length + b.length)
  c.set(a)
  c.set(b, a.length)
  return c
}

export { withDeadline }

class KeyboardNotReady extends Error {}

// Observe the same byte stream as WASM. A separate reader could steal a capability or topic frame.
async function watchVersion(link: JsByteLink, timeoutMs: number, signal?: AbortSignal, core?: Core) {
  signal?.throwIfAborted()
  let version: ProtocolVersion | undefined
  let rx: Uint8Array = new Uint8Array(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  let fail!: (reason: unknown) => void
  const deadline = new Promise<never>((_, reject) => {
    fail = reject
  })
  function arm() {
    clearTimeout(timer)
    timer = setTimeout(() => fail(transportError('version probe timed out')), timeoutMs)
  }

  function inspect(chunk: Uint8Array) {
    if (!chunk.length) throw transportError('link closed')
    arm()
    if (version) return
    rx = rx.length ? concat(rx, chunk) : chunk
    for (;;) {
      const delim = rx.indexOf(0)
      if (delim === -1) return
      const frame = cobsDecode(rx.subarray(0, delim))
      rx = rx.subarray(delim + 1)
      if (frame.length <= RYNK_HEADER_SIZE || frame[2] !== PROBE_SEQ) continue
      if ((frame[0]! | (frame[1]! << 8)) !== GET_VERSION) continue
      const status = frame[RYNK_HEADER_SIZE]
      if (status !== RESULT_OK) {
        const code = frame[RYNK_HEADER_SIZE + 1]
        if (status === RESULT_ERR && code === RYNK_ERROR_NOT_READY) throw new KeyboardNotReady('NotReady')
        throw new Error(`device rejected the version handshake (error ${code})`)
      }
      if (frame.length >= 6) {
        version = { major: frame[4]!, minor: frame[5]! }
        return
      }
    }
  }

  const peer: JsByteLink = {
    label: link.label,
    send: frame => Promise.race([link.send(frame), deadline]),
    close: () => link.close(),
    recv: async () => {
      try {
        const chunk = await Promise.race([link.recv(), deadline])
        if (timer !== undefined) inspect(chunk)
        return chunk
      }
      catch (error) {
        // Preserve the device's rejection before the WASM transport maps it to a generic I/O error.
        fail(error)
        throw error
      }
    },
  }
  const abort = () => fail(signal?.reason)
  signal?.addEventListener('abort', abort)
  try {
    arm()
    if (core) {
      const client = await Promise.race([core.connect(peer), deadline])
      if (!version) throw transportError('missing version reply')
      return { version, client }
    }
    await peer.send(cobsEncode(new Uint8Array([GET_VERSION & 0xFF, GET_VERSION >> 8, PROBE_SEQ])))
    for (;;) {
      await peer.recv()
      if (version) return { version, client: undefined }
    }
  }
  finally {
    signal?.removeEventListener('abort', abort)
    clearTimeout(timer)
    timer = undefined
    peer.send = frame => link.send(frame)
    peer.recv = () => link.recv()
  }
}

async function handshake(link: JsByteLink, timeoutMs: number, wait?: HandshakeOptions, core?: Core) {
  try {
    return await watchVersion(link, timeoutMs, wait?.signal, core)
  }
  catch (error) {
    if (!(error instanceof KeyboardNotReady) || !wait?.onWaiting) throw error

    // Poll only GetVersion on the open receiver until its keyboard returns.
    const controller = new AbortController()
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let wake: (() => void) | undefined
    const stop = (cause: unknown) => {
      controller.abort(cause)
      wake?.()
    }
    const cancel = () => stop(wait.signal?.reason)
    wait.signal?.throwIfAborted()
    wait.signal?.addEventListener('abort', cancel)
    const deadline = setTimeout(stop, KEYBOARD_WAIT_MS, error)
    try {
      wait.onWaiting(true)
      for (let delay = 150; ; delay = Math.min(500, delay * 2)) {
        await new Promise<void>((resolve) => {
          wake = resolve
          retryTimer = setTimeout(resolve, delay)
        })
        try {
          return await watchVersion(link, timeoutMs, controller.signal)
        }
        catch (cause) {
          if (controller.signal.aborted || !(cause instanceof KeyboardNotReady)) throw cause
        }
      }
    }
    finally {
      wait.signal?.removeEventListener('abort', cancel)
      clearTimeout(retryTimer)
      clearTimeout(deadline)
      wait.onWaiting(false)
    }
  }
}

export async function probeVersion(link: JsByteLink, timeoutMs = PROBE_TIMEOUT_MS, wait?: HandshakeOptions) {
  return (await handshake(link, timeoutMs, wait)).version
}

type Core = typeof import('./wasm/rynk_wasm.js')
let initializedCore: Core | undefined
let loadingCore: Promise<Core> | undefined

function loadCore(wasm?: BufferSource) {
  // A connection and the key catalog can start before either has finished instantiating WASM.
  loadingCore ??= import('./wasm/rynk_wasm.js').then(async (core) => {
    await core.default(wasm ? { module_or_path: wasm } : undefined)
    initializedCore = core
    return core
  }).catch((cause) => {
    loadingCore = undefined
    throw cause
  })
  return loadingCore
}

export function activeConnection(status: ConnectionStatus) {
  return initializedCore?.decide_active_connection(status)
}

// Node tests supply bytes because fetch cannot read the local WASM file.
export async function connectClient(link: JsByteLink, options: HandshakeOptions & { wasm?: BufferSource, timeoutMs?: number } = {}) {
  // A warm driver already requests the version and capabilities together.
  const loading = loadCore(options.wasm)
  loading.catch(() => {})
  const { version, client } = await handshake(link, options.timeoutMs ?? PROBE_TIMEOUT_MS, options, initializedCore)
  if (client) return { client, ...version }
  const core = await loading
  options.signal?.throwIfAborted()
  const connected = await withDeadline(core.connect(link), options.timeoutMs ?? PROBE_TIMEOUT_MS, 'handshake timed out')
  return { client: connected, ...version }
}

export async function keycodeTables(wasm?: BufferSource) {
  const core = await loadCore(wasm)
  return { hid: core.all_hid_keycodes() }
}

export type * from './wasm/rynk_wasm.js'
