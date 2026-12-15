import { expect, it, vi } from 'vitest'
import { WebHidLink } from './web'

it('ends a waiting WebHID read only when its own keyboard disconnects', async () => {
  const hid = new EventTarget() as HID
  const device = Object.assign(new EventTarget(), { close: vi.fn().mockResolvedValue(undefined) }) as unknown as HIDDevice
  const link = new WebHidLink(device, 'keyboard', hid)
  const read = link.recv()
  const received = vi.fn()
  void read.then(received)

  hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: new EventTarget() }))
  await Promise.resolve()
  expect(received).not.toHaveBeenCalled()

  hid.dispatchEvent(Object.assign(new Event('disconnect'), { device }))
  await expect(read).resolves.toEqual(new Uint8Array())
  await expect(link.recv()).resolves.toEqual(new Uint8Array())

  const remove = vi.spyOn(hid, 'removeEventListener')
  await link.close()
  expect(remove).toHaveBeenCalledWith('disconnect', expect.any(Function))
  expect(device.close).toHaveBeenCalledOnce()
})

it('preserves frame boundaries across queued HID reports and drains them before EOF', async () => {
  const hid = new EventTarget() as HID
  const device = Object.assign(new EventTarget(), { close: vi.fn().mockResolvedValue(undefined) }) as unknown as HIDDevice
  const link = new WebHidLink(device, 'keyboard', hid)
  const report = (bytes: number[]) => {
    const buffer = new Uint8Array(36)
    buffer.set(bytes, 2)
    device.dispatchEvent(Object.assign(new Event('inputreport'), { data: new DataView(buffer.buffer, 2, 32) }))
  }
  const full = Array.from({ length: 32 }, (_, i) => i + 1)
  report(full)
  report([0])
  report([1, 2, 0, 3, 4, 0])
  report([5, 6])
  hid.dispatchEvent(Object.assign(new Event('disconnect'), { device }))
  expect(await link.recv()).toEqual(new Uint8Array([...full, 0, 1, 2, 0, 3, 4, 0, 5, 6, 0]))
  expect(await link.recv()).toEqual(new Uint8Array())
  await link.close()
})
