import type { ConnectedDevice, TransportInfo } from '../rynk'
import { okAsync } from 'neverthrow'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestHidDevice, WebHidLink } from '../rynk/web'

const { discover, requestHid, resetStore, initStore, reboot, notify } = vi.hoisted(() => ({
  discover: vi.fn<() => Promise<TransportInfo[]>>(),
  requestHid: vi.fn<() => Promise<HIDDevice>>(),
  resetStore: vi.fn(),
  initStore: vi.fn(),
  reboot: vi.fn(),
  notify: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }))
vi.mock('../lib/toast.svelte', () => ({ toast: { error: notify } }))
vi.mock('../rynk', () => ({
  discover,
  requestHidDevice: requestHid,
  async withDeadline<T>(promise: Promise<T>) { return promise },
}))
vi.mock('./keyboard', () => ({
  keyboardStore: { connection: { phase: 'connected' }, initStore, reboot, resetStore },
}))

const connection: ConnectedDevice = {
  label: 'keyboard',
  link: new WebHidLink(new EventTarget() as HIDDevice, 'keyboard', new EventTarget() as HID),
}

function row(kind: 'usb' | 'hid', id: string, serialNumber?: string, reconnectKey = id): TransportInfo {
  const handle = kind === 'usb' ? { serialNumber } as USBDevice : {} as HIDDevice
  return { id, kind, label: 'keyboard', handle, reconnectKey: kind === 'hid' || serialNumber ? reconnectKey : undefined, connect: vi.fn().mockResolvedValue(connection) }
}

async function listed(rows: TransportInfo[]) {
  const { deviceStore } = await import('./devices.svelte')
  discover.mockResolvedValueOnce(rows)
  await deviceStore.scan()
  return deviceStore
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  initStore.mockResolvedValue({ isErr: () => false })
  reboot.mockImplementation(() => okAsync(undefined))
  vi.stubGlobal('localStorage', { removeItem: vi.fn() })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('re-enumerated devices', () => {
  it.each([
    ['usb', 'rynk-serial'],
    ['hid', undefined],
  ] as const)('opens the refreshed %s handle', async (kind, serialNumber) => {
    const old = row(kind, 'same', serialNumber)
    const live = row(kind, 'replacement', serialNumber, 'same')
    const store = await listed([old])
    discover.mockResolvedValueOnce([live])

    await store.connect(store.devices[0]!)

    expect(old.connect).not.toHaveBeenCalled()
    expect(live.connect).toHaveBeenCalledOnce()
    expect(initStore).toHaveBeenCalledWith(connection)
  })

  it('waits after Reboot for the old HID handle to be replaced', async () => {
    vi.useFakeTimers()
    const old = row('hid', 'same')
    const live = row('hid', 'replacement', undefined, 'same')
    const store = await listed([old])
    discover.mockResolvedValueOnce([old])
    await store.connect(store.devices[0]!)
    await store.reboot()

    discover
      .mockResolvedValueOnce([old])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([live])
    const reconnecting = store.connect(store.devices[0]!)
    await vi.advanceTimersByTimeAsync(700)
    await reconnecting

    expect(old.connect).toHaveBeenCalledOnce()
    expect(live.connect).toHaveBeenCalledOnce()
    expect(notify).not.toHaveBeenCalled()
  })

  it.each([
    ['usb', false],
    ['hid', true],
  ] as const)('asks the user to choose again for an unidentifiable %s handle', async (kind, ambiguous) => {
    const old = row(kind, 'same')
    const live = row(kind, 'same')
    const store = await listed([old])
    discover.mockResolvedValueOnce(ambiguous ? [live, row(kind, 'same')] : [live])

    await store.connect(store.devices[0]!)

    expect(old.connect).not.toHaveBeenCalled()
    expect(live.connect).not.toHaveBeenCalled()
    expect(initStore).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
  })
})

it('lists identical WebHID keyboards as distinct stable rows and opens the selected handle', async () => {
  const browser = await vi.importActual<typeof import('../rynk')>('../rynk')
  const keyboard = () => ({
    vendorId: 1,
    productId: 2,
    productName: 'Same keyboard',
    collections: [{ usagePage: 0xFF14, usage: 0x61 }],
    open: vi.fn().mockResolvedValue(undefined),
  })
  const first = Object.assign(new EventTarget(), keyboard())
  const second = Object.assign(new EventTarget(), keyboard())
  const getDevices = vi.fn().mockResolvedValue([first, second])
  vi.stubGlobal('navigator', { hid: Object.assign(new EventTarget(), { getDevices }) })
  const rows = await browser.discover()
  expect(rows).toHaveLength(2)
  expect(rows[0]!.id).not.toBe(rows[1]!.id)
  expect(rows[0]!.reconnectKey).toBe(rows[1]!.reconnectKey)

  getDevices.mockResolvedValue([second, first])
  const scanned = await browser.discover()
  expect(scanned.map(row => row.id)).toEqual([rows[1]!.id, rows[0]!.id])

  const store = await listed(rows)
  discover.mockResolvedValueOnce(scanned)
  await store.connect(rows[1]!)
  expect(second.open).toHaveBeenCalledOnce()
  expect(first.open).not.toHaveBeenCalled()
})

it('does not reconnect a removed keyboard to its formerly adjacent identical model', async () => {
  const first = row('hid', 'first', undefined, 'model')
  const second = row('hid', 'second', undefined, 'model')
  const store = await listed([first, second])
  discover.mockResolvedValueOnce([second])

  await store.connect(first)

  expect(second.connect).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
})

it('does not switch to an identical keyboard that remains after a background scan', async () => {
  const removed = row('hid', 'removed', undefined, 'model')
  const remaining = row('hid', 'remaining', undefined, 'model')
  const store = await listed([removed, remaining])
  discover.mockResolvedValue([remaining])
  await store.scan()

  await store.connect(removed)

  expect(remaining.connect).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
})

it('treats an empty WebHID picker as cancellation', async () => {
  vi.stubGlobal('navigator', { hid: { requestDevice: async () => [] } })

  await expect(requestHidDevice()).rejects.toMatchObject({ name: 'NotFoundError' })
})

it('keeps the startup disconnect preference when the browser picker is canceled', async () => {
  requestHid.mockRejectedValueOnce(new DOMException('No keyboard chosen', 'NotFoundError'))
  const store = await listed([])

  await store.pick('hid')

  expect(localStorage.removeItem).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('clears the startup disconnect preference after a keyboard is chosen', async () => {
  const chosen = row('hid', 'chosen')
  const store = await listed([])
  requestHid.mockResolvedValueOnce(chosen.handle as HIDDevice)
  discover.mockResolvedValueOnce([chosen])

  await store.pick('hid')

  expect(localStorage.removeItem).toHaveBeenCalledWith('rmk-stay-disconnected')
  expect(chosen.connect).toHaveBeenCalledOnce()
})
