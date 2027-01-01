import type { ConnectedDevice, TransportInfo } from '../rynk'
import { okAsync } from 'neverthrow'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestHidDevice, WebHidLink } from '../rynk/web'

const { discover, requestHid, keycodeTables, resetStore, initStore, reboot, notify } = vi.hoisted(() => ({
  discover: vi.fn<() => Promise<TransportInfo[]>>(),
  requestHid: vi.fn<() => Promise<HIDDevice>>(),
  keycodeTables: vi.fn(),
  resetStore: vi.fn(),
  initStore: vi.fn(),
  reboot: vi.fn(),
  notify: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => false }))
vi.mock('../lib/toast.svelte', () => ({ toast: { error: notify, warning: notify } }))
vi.mock('../rynk', () => ({
  discover,
  keycodeTables,
  requestHidDevice: requestHid,
  async withDeadline<T>(promise: Promise<T>) { return promise },
}))
vi.mock('./keyboard', async () => ({
  ...await import('./keyboard/errors'),
  keyboardStore: { connection: { phase: 'connected' }, initStore, reboot, resetStore, disconnect: vi.fn() },
}))

const connection: ConnectedDevice = {
  label: 'keyboard',
  link: new WebHidLink(new EventTarget() as HIDDevice, 'keyboard', new EventTarget() as HID),
}

function row(kind: 'usb' | 'hid', id: string, serialNumber?: string, reconnectKey = id): TransportInfo {
  const handle = kind === 'usb' ? { serialNumber } as USBDevice : {} as HIDDevice
  return { id, kind, label: 'keyboard', handle, reconnectKey: kind === 'usb' && serialNumber ? reconnectKey : undefined, connect: vi.fn().mockResolvedValue(connection) }
}

async function listed(rows: TransportInfo[]) {
  const { deviceStore } = await import('./devices.svelte')
  discover.mockResolvedValueOnce(rows)
  await deviceStore.scan()
  return deviceStore
}

// A cold import can outlast the per-test timeout on slow CI runners.
beforeAll(async () => import('./devices.svelte'), 60_000)

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  keycodeTables.mockResolvedValue({ hid: ['A'] })
  initStore.mockResolvedValue({ isErr: () => false })
  reboot.mockImplementation(() => okAsync(undefined))
  vi.stubGlobal('localStorage', { removeItem: vi.fn(), setItem: vi.fn() })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps the last result on screen while a method switch scans again', async () => {
  const { deviceStore } = await import('./devices.svelte')
  let finish!: (rows: TransportInfo[]) => void
  const pending = () => new Promise<TransportInfo[]>(resolve => (finish = resolve))
  discover.mockImplementation(pending)
  const first = deviceStore.scan()
  expect(deviceStore.firstScan).toBe(true)
  finish([row('hid', 'keyboard')])
  await first

  deviceStore.selectMethod('ble')
  expect(deviceStore.scanning).toBe(true)
  expect(deviceStore.firstScan).toBe(false)
  expect(deviceStore.visibleDevices.map(device => device.id)).toEqual(['keyboard'])
  finish([])
  await vi.waitFor(() => expect(deviceStore.scanning).toBe(false))
  expect(deviceStore.visibleDevices).toEqual([])
})

it('respects an explicit opt-in to automatic connection after disconnecting', async () => {
  const store = await listed([])
  store.setAutoConnect(true)
  expect(localStorage.removeItem).toHaveBeenCalledWith('rmk-stay-disconnected')
})

it.each([false, true])('keeps the session while macro text is pending (saving %s)', async (saving) => {
  const replacement = row('usb', 'other')
  const store = await listed([replacement])
  const { screens } = await import('../lib/screens.svelte')
  screens.macroText[1] = { value: 'pending', saving }
  await store.connect(replacement)
  await store.pick('hid')
  await store.disconnect()
  await store.openFirmware()
  expect(store.firmware).toBeNull()
  expect(replacement.connect).not.toHaveBeenCalled()
  expect(requestHid).not.toHaveBeenCalled()
  expect(resetStore).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith(expect.stringMatching(saving ? /finish saving/i : /cancel.*text step/i))
  expect(screens.canLeaveKeyboard('after-writes')).toBe(saving)
})

describe('picker startup', () => {
  it('respects a Bluetooth selection made during USB discovery', async () => {
    const { deviceStore } = await import('./devices.svelte')
    const { keyboardStore } = await import('./keyboard')
    const previous = keyboardStore.connection
    const usb = row('usb', 'only')
    discover.mockResolvedValue([usb])
    try {
      Object.assign(keyboardStore, { connection: null })
      const startup = deviceStore.boot()
      deviceStore.selectMethod('ble')
      await startup
      expect(discover).toHaveBeenCalledOnce()
      expect(deviceStore.method).toBe('ble')
      expect(usb.connect).not.toHaveBeenCalled()
    }
    finally {
      Object.assign(keyboardStore, { connection: previous })
    }
  })

  it('loads keycodes while opening a selected device and reuses them in the workspace', async () => {
    let finish!: (device: ConnectedDevice) => void
    const opening = new Promise<ConnectedDevice>((resolve) => {
      finish = resolve
    })
    const connect = vi.fn(() => opening)
    const device: TransportInfo = { kind: 'usb', id: 'one', label: 'keyboard', connect }
    const store = await listed([device])
    const { catalog } = await import('../lib/catalog.svelte')
    expect(keycodeTables).not.toHaveBeenCalled()

    const pending = store.connect(device)
    try {
      await vi.waitFor(() => expect(connect).toHaveBeenCalledOnce())
      expect(initStore).not.toHaveBeenCalled()
      expect(keycodeTables).toHaveBeenCalledOnce()
    }
    finally {
      finish(connection)
      await pending
    }
    await catalog.load()
    expect(keycodeTables).toHaveBeenCalledOnce()
    expect(catalog.hid).toEqual(['A'])
  })

  it('lets the workspace retry after a failed preload', async () => {
    const device: TransportInfo = { kind: 'ble', id: 'two', label: 'keyboard', connect: async () => connection }
    const store = await listed([device])
    keycodeTables.mockRejectedValueOnce(new Error('load failed'))
    await store.connect(device)
    expect(initStore).toHaveBeenCalledWith(connection)
    const { catalog } = await import('../lib/catalog.svelte')
    expect(catalog.hid).toEqual([])
    await catalog.load()
    expect(catalog.hid).toEqual(['A'])
    expect(keycodeTables).toHaveBeenCalledTimes(2)
  })
})

describe('re-enumerated devices', () => {
  it('refreshes a stale native USB row without automatically opening its replacement', async () => {
    const old: TransportInfo = { kind: 'usb', id: 'old', label: 'keyboard', connect: vi.fn().mockRejectedValue('no Rynk keyboard old') }
    const replacement = { ...old, id: 'new', connect: vi.fn() }
    const store = await listed([old])
    discover.mockResolvedValueOnce([replacement])
    await store.connect(old)
    expect(store.devices).toEqual([replacement])
    expect(replacement.connect).not.toHaveBeenCalled()
    expect(initStore).not.toHaveBeenCalled()
  })

  it('opens a refreshed USB handle identified by serial number', async () => {
    const old = row('usb', 'same', 'rynk-serial')
    const live = row('usb', 'replacement', 'rynk-serial', 'same')
    const store = await listed([old])
    discover.mockResolvedValueOnce([live])
    await store.connect(old)
    expect(old.connect).not.toHaveBeenCalled()
    expect(live.connect).toHaveBeenCalledOnce()
    expect(initStore).toHaveBeenCalledWith(connection)
  })

  it('reopens a USB receiver that stays attached while its keyboard reboots', async () => {
    const receiver = row('usb', 'dongle')
    const store = await listed([receiver])
    discover.mockResolvedValue([receiver])
    await store.connect(receiver)
    await store.reboot()
    await store.connect(receiver)
    expect(receiver.connect).toHaveBeenCalledTimes(2)
  })

  it('waits for a directly attached USB keyboard to re-enumerate after reboot', async () => {
    vi.useFakeTimers()
    const old = row('usb', 'old', 'serial')
    const next = row('usb', 'new', 'serial', 'old')
    const store = await listed([old])
    discover.mockResolvedValueOnce([old])
    await store.connect(old)
    await store.reboot()
    discover.mockResolvedValueOnce([]).mockResolvedValueOnce([next])
    const attempt = store.connect(old)
    await vi.advanceTimersByTimeAsync(300)
    await attempt
    expect(next.connect).toHaveBeenCalledOnce()
  })

  it('requires selection of a new HID handle after reboot and stays on Bluetooth', async () => {
    vi.useFakeTimers()
    const old = row('hid', 'same')
    const live = row('hid', 'replacement')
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
    expect(live.connect).not.toHaveBeenCalled()
    expect(store.method).toBe('ble')
    expect(notify).toHaveBeenCalledWith('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
    discover.mockResolvedValueOnce([live])
    await store.connect(store.devices[0]!)
    expect(live.connect).toHaveBeenCalledOnce()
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

function hidKeyboard() {
  return Object.assign(new EventTarget(), {
    vendorId: 1,
    productId: 2,
    productName: 'Same keyboard',
    collections: [{ usagePage: 0xFF14, usage: 0x61 }],
    open: vi.fn().mockResolvedValue(undefined),
  })
}

it('lists identical WebHID keyboards as distinct stable rows and opens the selected handle', async () => {
  const browser = await vi.importActual<typeof import('../rynk')>('../rynk')
  const first = hidKeyboard()
  const second = hidKeyboard()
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

it('asks for a fresh selection when a single WebHID row is replaced by the same model', async () => {
  const browser = await vi.importActual<typeof import('../rynk')>('../rynk')
  const other = hidKeyboard()
  const getDevices = vi.fn().mockResolvedValueOnce([hidKeyboard()]).mockResolvedValueOnce([other])
  vi.stubGlobal('navigator', { hid: Object.assign(new EventTarget(), { getDevices }) })
  const store = await listed(await browser.discover())
  discover.mockResolvedValueOnce(await browser.discover())
  await store.connect(store.devices[0]!)
  expect(other.open).not.toHaveBeenCalled()
  expect(initStore).not.toHaveBeenCalled()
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

it('releases the editor before updating and prevents other opens while updating', async () => {
  const { keyboardStore } = await import('./keyboard')
  const device = row('usb', 'active')
  const store = await listed([device])
  discover.mockResolvedValue([device])
  await store.connect(device)
  expect(store.connectedId).toBe(device.id)
  let finish!: () => void
  vi.mocked(keyboardStore.disconnect).mockReturnValueOnce(new Promise(resolve => finish = resolve))
  const opening = store.openFirmware()
  expect(store.firmware).toBeNull()
  finish()
  await opening
  expect(store.firmware?.transport).toBe(device)
  expect(store.connectedId).toBeNull()
  await store.connect(device)
  await store.pick('hid')
  expect(device.connect).toHaveBeenCalledOnce()
  expect(requestHid).not.toHaveBeenCalled()
  store.firmwareBusy = true
  store.closeFirmware()
  expect(store.firmware).not.toBeNull()
  store.firmwareBusy = false
  store.closeFirmware()
  expect(store.firmware).toBeNull()
})
