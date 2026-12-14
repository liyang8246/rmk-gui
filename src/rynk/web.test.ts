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
