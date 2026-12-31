import type { JsByteLink } from '../../rynk'
import type { DeltaBlock } from './delta'
import { cobsDecode, cobsEncode, withDeadline } from '../../rynk/core'

// Only the Rynk 0.5 update endpoints are used while the editor is disconnected.
const DFU = 0x0A02
const MALFORMED = 'Invalid keyboard response.'
const errors = ['Malformed', 'NotReady', 'StorageFault', 'Internal', 'Unimplemented', 'Invalid', 'UnknownCmd', 'Locked', 'Busy']

export class Rejected extends Error {
  constructor(readonly code: string) {
    super(`Keyboard rejected the request (${code}).`)
  }
}

function uint(n: number) {
  const bytes = []
  for (; n > 127; n >>>= 7) bytes.push((n & 127) | 128)
  bytes.push(n)
  return bytes
}

class Reply {
  private pos = 0

  constructor(private data: Uint8Array) {}

  byte() {
    if (this.pos >= this.data.length) throw new Error(MALFORMED)
    return this.data[this.pos++]!
  }

  uint() {
    let value = 0
    for (let shift = 0; shift <= 28; shift += 7) {
      const b = this.byte()
      if (shift === 28 && b > 15) break
      value |= (b & 127) << shift
      if (b < 128) return value >>> 0
    }
    throw new Error(MALFORMED)
  }

  bytes(len = this.uint()) {
    const start = this.pos
    this.pos += len
    if (this.pos > this.data.length) throw new Error(MALFORMED)
    return this.data.subarray(start, this.pos)
  }

  end() {
    if (this.pos !== this.data.length) throw new Error(MALFORMED)
  }
}

export class Wire {
  private seq = 0
  private bytes: Uint8Array = new Uint8Array(0)

  constructor(private link: JsByteLink) {}

  async close() {
    await withDeadline(this.link.close(), 2_000, 'Disconnect timed out.').catch(() => {})
  }

  private async send(cmd: number, payload: number[]) {
    this.seq = this.seq % 255 + 1
    const frame = cobsEncode(Uint8Array.of(cmd & 255, cmd >> 8, this.seq, ...payload))
    await withDeadline(this.link.send(frame), 12_000, 'Keyboard stopped accepting data.')
    return this.seq
  }

  private async reply(cmd: number, seq: number): Promise<Reply> {
    const deadline = performance.now() + 22_000
    for (;;) {
      const end = this.bytes.indexOf(0)
      if (end < 0) {
        const remaining = deadline - performance.now()
        if (remaining <= 0 || this.bytes.length > 65536) throw new Error(MALFORMED)
        const part = await withDeadline(this.link.recv(), remaining, 'Keyboard stopped responding.')
        if (!part.length) throw new Error('Keyboard disconnected.')
        const data = new Uint8Array(this.bytes.length + part.length)
        data.set(this.bytes)
        data.set(part, this.bytes.length)
        this.bytes = data
        continue
      }
      const packet = this.bytes.subarray(0, end)
      this.bytes = this.bytes.subarray(end + 1)
      if (!packet.length) continue
      let boundary = 0
      while (boundary < packet.length) boundary += packet[boundary]!
      if (boundary !== packet.length) throw new Error(MALFORMED)
      const frame = cobsDecode(packet)
      if (frame[1]! & 128 || frame[2] !== seq) continue
      if ((frame[0]! | (frame[1]! << 8)) !== cmd || frame.length < 4) throw new Error(MALFORMED)
      if (frame[3] === 1 && frame.length === 5) throw new Rejected(errors[frame[4]!] ?? 'Unknown')
      if (frame[3] !== 0) throw new Error(MALFORMED)
      return new Reply(frame.subarray(4))
    }
  }

  private async request(cmd: number, ...payload: number[]) {
    return this.reply(cmd, await this.send(cmd, payload))
  }

  async identify() {
    await withDeadline(this.link.send(Uint8Array.of(0)), 5_000, 'Keyboard unavailable.')
    const version = await this.request(1)
    if (version.byte() !== 0 || version.byte() !== 5) throw new Error('This update requires Rynk 0.5.')
    version.end()
    const capabilities = await this.request(2)
    const [, rows, cols] = capabilities.bytes(7)
    capabilities.uint() // macro_space_size is variable width.
    capabilities.bytes(6)
    const split = capabilities.byte()
    const count = capabilities.byte()
    capabilities.bytes(3)
    if (capabilities.byte()) capabilities.byte()
    const limit = capabilities.uint()
    capabilities.bytes(3)
    capabilities.end()
    if (split > 1 || !rows || !cols) throw new Error(MALFORMED)
    const info = await this.request(10)
    info.bytes(3)
    const vendor = info.uint()
    const product = info.uint()
    info.bytes()
    const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    const name = decode.decode(info.bytes())
    const serial = decode.decode(info.bytes())
    info.end()
    const hasSerial = serial.startsWith('rynk:') && serial.length > 5 && serial !== 'rynk:RMK'
    return { rows, cols, limit, roles: split ? count + 1 : 1, name, hasSerial, identity: JSON.stringify([vendor, product, name, serial]) }
  }

  async info(role: number) {
    const reply = await this.request(0x0A03, role)
    const target = reply.bytes(20)
    const key = reply.bytes(32)
    const crc = reply.uint()
    const capacity = reply.uint()
    reply.end()
    return { target, key, crc, capacity }
  }

  async status(poll = false) {
    const reply = await this.request(poll ? 7 : 6)
    const locked = reply.byte()
    reply.bytes(2)
    const count = reply.uint()
    if (locked > 1 || count > 4) throw new Error(MALFORMED)
    const keys = Array.from({ length: count }, (): [number, number] => [reply.byte(), reply.byte()])
    reply.end()
    return { locked: locked === 1, keys }
  }

  async relock() {
    (await this.request(8)).end()
  }

  async matrix() {
    const reply = await this.request(0x0802)
    const bits = reply.bytes()
    reply.end()
    return bits
  }

  async command(action: 'start' | 'abort' | 'finish', len = 0, role = 0, crc = 0) {
    const payload = action === 'start' ? [0, role, ...uint(len), ...uint(crc)] : [action === 'finish' ? 2 : 3]
    const reply = await this.request(DFU, ...payload)
    if (reply.uint() !== (action === 'finish' ? len : 0)) throw new Error('Unexpected firmware offset.')
    reply.end()
  }

  async write(image: Uint8Array, blocks: DeltaBlock[] | undefined, width: number, progress: (n: number) => void, signal?: AbortSignal) {
    const pending: { seq: number, end: number }[] = []
    const total = blocks?.length ?? Math.ceil(image.length / width)
    const ack = async () => {
      const { seq, end } = pending.shift()!
      const reply = await this.reply(DFU, seq)
      if (reply.uint() !== end) throw new Error('Firmware write offset did not match.')
      reply.end()
      progress(end)
    }
    for (let i = 0; i < total; i++) {
      signal?.throwIfAborted()
      const block = blocks?.[i]
      const offset = block?.offset ?? i * width
      const data = block?.data ?? image.subarray(offset, offset + width)
      const header = block
        ? [4, ...uint(block.baseCrc), ...uint(offset), ...uint(block.len), ...(block.part === undefined ? [0] : [1, ...uint(block.part)])]
        : [1, ...uint(offset)]
      const seq = await this.send(DFU, [...header, ...uint(data.length), ...data])
      pending.push({ seq, end: offset + (block?.len ?? data.length) })
      // The first reply proves that the physical grant reached the peripheral.
      if (i === 0 || pending.length === 8) await ack()
    }
    while (pending.length) await ack()
  }
}
