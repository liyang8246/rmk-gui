import type { JsByteLink, TransportInfo } from '../../rynk'
import type { Image, Release } from './package'
import { discover, withDeadline } from '../../rynk'
import { cached, remember } from './cache'
import { delta } from './delta'
import { chooseImage, crc32, equal } from './package'
import { Rejected, Wire } from './wire'

export interface OtaTransport extends Pick<TransportInfo, 'kind' | 'id' | 'label' | 'reconnectKey'> {
  connect: () => Promise<{ link: JsByteLink }>
}

export interface Progress {
  stage: 'checking' | 'current' | 'unlock' | 'release' | 'authorize' | 'sending' | 'verifying' | 'reconnecting' | 'complete'
  role: number
  keys?: [number, number][]
  sent?: number
  total?: number
  delta?: boolean
}

interface Options {
  signal?: AbortSignal
  transport?: OtaTransport
  discover?: () => Promise<OtaTransport[]>
}

type Notify = (progress: Progress) => void
type Identity = Awaited<ReturnType<Wire['identify']>>

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

async function until(signal: AbortSignal | undefined, check: () => Promise<boolean>, ms: number, message: string, poll = 100) {
  const deadline = performance.now() + ms
  do {
    signal?.throwIfAborted()
    if (await check()) return
    await sleep(poll)
  } while (performance.now() < deadline)
  throw new Error(message)
}

async function open(device: OtaTransport) {
  const connecting = device.connect()
  try {
    const { link } = await withDeadline(connecting, 15_000, 'Could not connect to the keyboard.')
    return new Wire(link)
  }
  catch (error) {
    void connecting.then(({ link }) => link.close()).catch(() => {})
    throw error
  }
}

function rediscover(original: OtaTransport, device: Identity, devices: OtaTransport[]) {
  const wired = devices.filter(d => d.kind === original.kind)
  if (original.reconnectKey) {
    const matches = wired.filter(d => d.reconnectKey === original.reconnectKey)
    return matches.length === 1 ? matches[0] : undefined
  }
  const same = wired.find(d => d.id === original.id)
  if (same || !device.hasSerial) return same
  // WebHID and native USB may issue new handles. Probe one candidate and recheck its full Rynk identity.
  const candidates = wired.filter(d => d.label === original.label)
  return candidates.length === 1 ? candidates[0] : undefined
}

async function readInfo(wire: Wire, role: number, signal?: AbortSignal, expected?: Image) {
  const deadline = performance.now() + (expected ? 45_000 : 15_000)
  do {
    signal?.throwIfAborted()
    try {
      const info = await wire.info(role)
      if (!expected || (info.crc === expected.crc32 && equal(info.target, expected.target))) return info
    }
    catch (error) {
      if (!(error instanceof Rejected) || !['Busy', 'NotReady'].includes(error.code)) throw error
    }
    await sleep(150)
  } while (performance.now() < deadline)
  throw new Error(expected ? 'The new firmware was not confirmed. Check for a rollback.' : 'Wake all halves and try again.')
}

async function authorize(wire: Wire, device: Identity, role: number, image: Image, notify: Notify, signal?: AbortSignal) {
  const { locked, keys } = await wire.status()
  if (!locked || !keys.length || keys.some(([r, c]) => r >= device.rows || c >= device.cols))
    throw new Error('Expected a locked keyboard with a physical unlock combination.')
  notify({ stage: 'unlock', role, keys })
  await until(signal, async () => !(await wire.status(true)).locked, 30_000, 'Keyboard unlock timed out.')
  const waitFor = (pressed: boolean) => until(signal, async () => {
    const bits = await wire.matrix()
    return keys.every(([r, c]) => {
      const byte = bits[r * Math.ceil(device.cols / 8) + (c >> 3)]
      return byte !== undefined && Boolean(byte & (1 << (c & 7))) === pressed
    })
  }, 8_000, 'Physical confirmation timed out.', 45)
  notify({ stage: 'release', role, keys })
  await waitFor(false)
  const crc = crc32(image.signed)
  const start = () => wire.command('start', image.signed.length, role, crc)
  let needsGrant = false
  try {
    await start()
  }
  catch (error) {
    if (!(error instanceof Rejected) || error.code !== 'Locked') throw error
    needsGrant = true
  }
  notify({ stage: 'authorize', role, keys })
  await waitFor(true)
  if (needsGrant) {
    await sleep(60) // Let the independent 50 ms key sampler observe the second press.
    signal?.throwIfAborted()
    await start()
  }
}

async function prepare(key: Uint8Array, target: Uint8Array, crc: number, image: Image) {
  const base = await cached(key, target, crc)
  // An empty dictionary encodes a self-contained compressed image without any flash references.
  const blocks = await delta(base ?? new Uint8Array(), image.signed, crc)
  return { blocks, delta: !!blocks && !!base }
}

async function download(wire: Wire, device: Identity, role: number, image: Image, transfer: Awaited<ReturnType<typeof prepare>>, notify: Notify, signal?: AbortSignal) {
  let committed = false
  const total = image.signed.length
  try {
    await authorize(wire, device, role, image, notify, signal)
    const progress = (sent: number) => notify({ stage: 'sending', role, sent, total, delta: transfer.delta })
    progress(0)
    let last = 0
    // Forwarded data fills two 224-byte split requests without a third tail packet.
    await wire.write(image.signed, transfer.blocks, role ? 448 : 464, (end) => {
      if (!last || end - last >= 22400 || end === total) {
        last = end
        progress(end)
      }
    }, signal)
    signal?.throwIfAborted()
    if (last !== total) throw new Error('Incomplete firmware download.')
    notify({ stage: 'verifying', role, total })
    await wire.command('finish', total)
    committed = true
    notify({ stage: 'reconnecting', role })
  }
  finally {
    if (!committed) {
      await wire.command('abort').catch(() => {})
      await wire.relock().catch(() => {})
    }
    else if (role) {
      await wire.relock()
    }
  }
}

export async function upgrade(release: Release, notify: Notify, options: Options = {}): Promise<void> {
  const { signal, discover: devices = discover } = options
  signal?.throwIfAborted()
  notify({ stage: 'checking', role: 0 })
  const { name, key, roles } = release
  const matches = options.transport ? [options.transport] : (await devices()).filter(d => d.label === name && d.kind !== 'tcp')
  const original = matches[0]
  if (matches.length !== 1 || !original || original.kind === 'tcp')
    throw new Error(`Connect exactly one ${name} keyboard and try again.`)
  let wire = await open(original)
  try {
    const device = await wire.identify()
    if (device.name !== name || device.roles !== roles.length) throw new Error('The package does not match this keyboard.')
    if (device.limit < 472) throw new Error('This keyboard cannot receive full firmware blocks.')
    const plan = []
    for (let role = roles.length - 1; role >= 0; role--) {
      const { target, crc, capacity, key: trusted } = await readInfo(wire, role, signal)
      if (!equal(key, trusted)) throw new Error('The keyboard does not trust this signing key.')
      const image = chooseImage(release, role, target, crc)
      if (image.signed.length > capacity) throw new Error('The image is too large for the available slot.')
      const current = crc === image.crc32
      const transfer = current ? undefined : prepare(key, target, crc, image)
      plan.push({ role, image, target, crc, capacity, transfer })
    }
    for (const step of plan) {
      const { role, image } = step
      if (!step.transfer) {
        notify({ stage: 'current', role })
        continue
      }
      const transfer = await step.transfer
      const now = await readInfo(wire, role, signal)
      if (now.crc !== step.crc || now.capacity !== step.capacity || !equal(now.target, step.target) || !equal(now.key, key))
        throw new Error('The keyboard changed during preflight. Select the package again.')
      await download(wire, device, role, image, transfer, notify, signal)
      if (role) {
        const next = await readInfo(wire, role, signal, image)
        if (!equal(next.key, key) || !(await wire.status()).locked) throw new Error('Peripheral verification failed.')
        await remember(key, image).catch(() => {})
      }
      else {
        await wire.close()
        await sleep(250)
        await until(signal, async () => {
          try {
            const next = original.kind === 'ble'
              ? original
              : rediscover(original, device, await devices())
            if (!next) return false
            wire = await open(next)
            const after = await wire.identify()
            if (after.identity === device.identity && after.roles === device.roles) return true
          }
          catch {
            // A rebooting keyboard can reappear before its GATT service is ready.
          }
          await wire.close()
          return false
        }, 100_000, 'Reconnect this keyboard and choose the same package to verify it.', 300)
      }
    }
    // Confirm the main trial boot before waiting for a sleeping peripheral.
    for (const { role, image } of plan.reverse()) {
      const now = await readInfo(wire, role, signal, image)
      if (!equal(now.key, key)) throw new Error('The signing key changed after restart.')
    }
    if (!(await wire.status()).locked) throw new Error('The keyboard did not lock after the update.')
    await Promise.all(plan.filter(step => !step.transfer || !step.role).map(({ image }) => remember(key, image)))
    notify({ stage: 'complete', role: 0 })
  }
  finally {
    await wire.close()
  }
}
