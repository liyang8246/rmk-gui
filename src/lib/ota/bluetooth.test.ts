import { afterEach, expect, it, vi } from 'vitest'
import { canRequestBle, requestBle } from './bluetooth'

afterEach(() => vi.unstubAllGlobals())

it('only opens the selected GATT service and sends ordered writes without response', async () => {
  const writes: Uint8Array[] = []
  const input = Object.assign(new EventTarget(), {
    startNotifications: vi.fn(async () => {}),
    value: new DataView(Uint8Array.of(9, 0xAB, 7, 0).buffer, 1, 2),
  })
  const output = {
    writeValueWithoutResponse: async (bytes: Uint8Array) => {
      expect(input.startNotifications).toHaveBeenCalledOnce()
      writes.push(bytes)
    },
  }
  const getCharacteristic = vi.fn(async (uuid: string) => uuid.startsWith('80f9319b') ? input : output)
  const getPrimaryService = vi.fn(async () => ({ getCharacteristic }))
  const gatt = { connect: async () => ({ getPrimaryService }), disconnect: vi.fn() }
  const device = Object.assign(new EventTarget(), { id: 'test', gatt })
  const requestDevice = vi.fn(async () => device)
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } })
  expect(canRequestBle()).toBe(true)
  const transport = await requestBle('Test')
  expect(requestDevice).toHaveBeenCalledWith({ filters: [{ name: 'Test' }], optionalServices: ['10900067-537f-4f0a-9b55-929e271f61ab'] })
  const { link } = await transport.connect()
  expect(getPrimaryService).toHaveBeenCalledWith('10900067-537f-4f0a-9b55-929e271f61ab')
  const frame = Uint8Array.from({ length: 477 }, (_, i) => i)
  await link.send(frame)
  expect(writes).toEqual([frame.slice(0, 244), frame.slice(244)])
  input.dispatchEvent(new Event('characteristicvaluechanged'))
  expect(await link.recv()).toEqual(Uint8Array.of(0xAB, 7))
  device.dispatchEvent(new Event('gattserverdisconnected'))
  expect((await link.recv()).length).toBe(0)
  await link.close()
  expect(gatt.disconnect).toHaveBeenCalledOnce()
})

it('does not initiate Bluetooth discovery without the browser capability', async () => {
  vi.stubGlobal('navigator', {})
  expect(canRequestBle()).toBe(false)
  await expect(requestBle('Test')).rejects.toThrow(/Web Bluetooth/)
})
