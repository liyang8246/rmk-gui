import { beforeEach, expect, it, vi } from 'vitest'
import { TauriByteLink } from './tauri'

interface ReceiveWindow {
  session: string
  channel: { onmessage: (data: number[]) => void }
  count: number
}

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    constructor(readonly onmessage: (data: number[]) => void) {}
  },
  invoke,
}))

const windows: ReceiveWindow[] = []
beforeEach(() => {
  windows.length = 0
  invoke.mockReset().mockImplementation(async (command: string, args: ReceiveWindow) => {
    if (command === 'rynk_stream') windows.push(args)
  })
})

it('requests a bounded window only when needed and keeps the byte stream in order', async () => {
  const link = new TauriByteLink('one', 'keyboard')
  expect(invoke).not.toHaveBeenCalled()
  const first = link.recv()
  await Promise.resolve()
  expect(windows).toHaveLength(1)
  const { session, channel, count } = windows[0]!
  expect(session).toBe('one')
  expect(count).toBeGreaterThan(1)
  channel.onmessage([2, 1])
  await expect(first).resolves.toEqual(new Uint8Array([2, 1]))
  for (let i = 1; i < count; ++i) channel.onmessage([0, i])
  for (let i = 1; i < count; ++i) await expect(link.recv()).resolves.toEqual(new Uint8Array([0, i]))
  expect(windows).toHaveLength(1)
  const tail = link.recv()
  await Promise.resolve()
  expect(windows).toHaveLength(2)
  windows[1]!.channel.onmessage([5])
  windows[1]!.channel.onmessage([])
  await expect(tail).resolves.toEqual(new Uint8Array([5]))
  await expect(link.recv()).resolves.toEqual(new Uint8Array())
  expect(windows).toHaveLength(2)
})

it('ends a pending read on close and ignores late packets', async () => {
  const link = new TauriByteLink('two', 'keyboard')
  const pending = link.recv()
  await Promise.resolve()
  await link.close()
  await expect(pending).resolves.toEqual(new Uint8Array())
  windows[0]!.channel.onmessage([7])
  await expect(link.recv()).resolves.toEqual(new Uint8Array())
  expect(invoke).toHaveBeenLastCalledWith('rynk_close', { session: 'two' })
})

it('reports a failed channel request to the reader', async () => {
  const link = new TauriByteLink('three', 'keyboard')
  invoke.mockRejectedValueOnce(new Error('link closed'))
  await expect(link.recv()).rejects.toThrow('link closed')
  await link.close()
})

it('delivers queued bytes before disconnect to readers waiting together', async () => {
  const link = new TauriByteLink('four', 'keyboard')
  const packets = Promise.all([link.recv(), link.recv(), link.recv()])
  await Promise.resolve()
  expect(windows).toHaveLength(1)
  const { channel } = windows[0]!
  channel.onmessage([2, 11, 0])
  channel.onmessage([2, 12, 0])
  channel.onmessage([])
  await expect(packets).resolves.toEqual([new Uint8Array([2, 11, 0]), new Uint8Array([2, 12, 0]), new Uint8Array()])
})

it('sends raw binary frames and accepts binary ArrayBuffer channel payloads', async () => {
  const link = new TauriByteLink('bin', 'keyboard')
  const frame = new Uint8Array([2, 1, 0])
  await link.send(frame)
  expect(invoke).toHaveBeenCalledWith('rynk_send', frame, { headers: { 'x-rynk-session': 'bin' } })

  const pending = link.recv()
  await Promise.resolve()
  const buf = new Uint8Array([4, 9, 0]).buffer
  ;(windows[0]!.channel as unknown as { onmessage: (d: ArrayBuffer) => void }).onmessage(buf)
  await expect(pending).resolves.toEqual(new Uint8Array([4, 9, 0]))
})
