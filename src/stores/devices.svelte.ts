import type { ConnectedDevice, TransportInfo } from '../rynk'
import type { KeyboardError } from './keyboard'
import { isTauri } from '@tauri-apps/api/core'
import { preference, savePreference } from '../lib/preferences'
import { toast } from '../lib/toast.svelte'
import { canUseWebHid, canUseWebUsb, closeAllSessions, discover, requestHidDevice, requestUsbDevice, withDeadline } from '../rynk'
import { explainKeyboardError, keyboardStore, toKeyboardError } from './keyboard'

/// Set by an explicit disconnect: a reload must land on the connect screen,
/// not silently re-adopt the keyboard the user just left. Any deliberate
/// connect clears it.
const STAY_DISCONNECTED_KEY = 'rmk-stay-disconnected'
const AUTO_CONNECT_KEY = 'rmk-auto-connect'

/// Opening can park forever, not just fail — a wedged device, a BLE link that
/// never completes. Generous enough for a slow radio, but bounded, so the
/// store always gets its `connecting` state back.
const OPEN_TIMEOUT_MS = 15_000
const REENUMERATION_TIMEOUT_MS = 15_000
const REENUMERATION_POLL_MS = 300

async function connectWithDeadline(info: TransportInfo): Promise<ConnectedDevice> {
  const opening = info.connect()
  // Start the picker while the transport opens. Workspace retries if the preload fails.
  void import('../lib/catalog.svelte').then(m => m.catalog.load()).catch(() => {})
  try {
    return await withDeadline(opening, OPEN_TIMEOUT_MS, 'connect timed out')
  }
  catch (e) {
    // An open that succeeds after the deadline would hold the port and block
    // every later attempt; close it whenever it finally lands.
    void opening.then(d => d.link.close()).catch(() => {})
    throw e
  }
}

function methodFor(kind: TransportInfo['kind']) {
  return kind === 'ble' || kind === 'hid' ? 'ble' : 'usb'
}

class DeviceStoreClass {
  method = $state<'usb' | 'ble'>('usb')
  #devices = $state.raw<TransportInfo[]>([])
  #scanning = $state(false)
  bleUnavailable = $state(false)
  /// Transport id being connected, so only that row shows a spinner.
  #connecting = $state<string | null>(null)
  /// Rows whose last connect attempt failed: falling back to 'ready' would be
  /// a lie about a keyboard that just proved otherwise. A new attempt on the
  /// same row clears its mark.
  #failed = $state<string[]>([])
  #connectedId = $state<string | null>(null)
  #rebootedDevice: TransportInfo | undefined
  #booted = false
  #autoConnect = $state(true)

  get devices() { return this.#devices }
  get visibleDevices() { return this.#devices.filter(device => methodFor(device.kind) === this.method) }
  get autoConnect() { return this.#autoConnect }

  setAutoConnect(enabled: boolean) {
    this.#autoConnect = enabled
    savePreference(AUTO_CONNECT_KEY, String(enabled))
    if (enabled) savePreference(STAY_DISCONNECTED_KEY, null)
  }

  get scanning() { return this.#scanning }
  get connecting() { return this.#connecting }

  /// Only meaningful while the session is live: the keyboard store owns the
  /// connection, and it can drop the link without telling us which id died.
  get connectedId() {
    return keyboardStore.connection?.phase === 'connected' ? this.#connectedId : null
  }

  async scan(): Promise<TransportInfo[] | undefined> {
    this.#scanning = true
    try {
      let unavailable = false
      const devices = await discover(() => {
        unavailable = true
      })
      this.bleUnavailable = unavailable
      this.#devices = devices
      // Marks are per-row; a row that vanished takes its mark with it.
      this.#failed = this.#failed.filter(id => devices.some(d => d.id === id))
      return devices
    }
    catch (e) {
      this.fail(toKeyboardError(e))
    }
    finally {
      this.#scanning = false
    }
  }

  /// Startup: drop sessions a reloaded frontend left holding the port, list what
  /// is attached, and connect when there is exactly one candidate.
  async boot(): Promise<void> {
    if (this.#booted) return
    this.#booted = true
    this.#autoConnect = preference(AUTO_CONNECT_KEY) !== 'false'
    this.#scanning = true
    // Native only: a reloaded frontend leaves the Rust side holding the port.
    if (isTauri()) await closeAllSessions().catch(() => {})
    await this.scan()
    if (!this.#autoConnect || preference(STAY_DISCONNECTED_KEY) !== null) return
    const only = this.#devices.length === 1 ? this.#devices[0] : undefined
    if (only && !keyboardStore.connection) await this.connect(only)
  }

  reboot(): ReturnType<typeof keyboardStore.reboot> {
    const connected = this.#devices.find(device => device.id === this.connectedId)
    this.#rebootedDevice = connected?.handle ? connected : undefined
    return keyboardStore.reboot().orTee((error) => {
      if (this.#rebootedDevice === connected && (error.type === 'rynk' || error.type === 'invalid'))
        this.#rebootedDevice = undefined
    })
  }

  private async refreshWebDevice(info: TransportInfo): Promise<TransportInfo | undefined> {
    const { reconnectKey } = info
    const matching = (device: TransportInfo) => reconnectKey !== undefined && device.reconnectKey === reconnectKey
    const previous = this.#devices.filter(matching)
    const wasUnique = previous.length === 1 && previous[0]?.handle === info.handle
    const rebooted = this.#rebootedDevice?.id === info.id ? this.#rebootedDevice : undefined
    if (rebooted) this.#rebootedDevice = undefined
    const deadline = Date.now() + REENUMERATION_TIMEOUT_MS
    let detached = false
    for (;;) {
      const devices = await this.scan()
      if (!devices) return
      const replacements = devices.filter(matching)
      const live = devices.find(device => device.handle === info.handle)
        ?? (wasUnique && replacements.length === 1 ? replacements[0] : undefined)
      // macOS can list a Bluetooth HID handle for several seconds after Reboot.
      detached ||= rebooted !== undefined && !devices.some(device => device.handle === rebooted.handle)
      if (live && (rebooted?.kind !== 'hid' || detached || live.handle !== rebooted.handle)) return live
      if (!rebooted || Date.now() >= deadline) break
      if (!reconnectKey && detached && devices.some(d => d.kind === info.kind)) break
      await new Promise<void>(resolve => setTimeout(resolve, REENUMERATION_POLL_MS))
    }
    toast.error('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
  }

  async connect(info: TransportInfo): Promise<void> {
    if (this.#connecting) return
    savePreference(STAY_DISCONNECTED_KEY, null)
    this.method = methodFor(info.kind)
    this.#connecting = info.id
    try {
      if (info.handle) {
        const live = await this.refreshWebDevice(info)
        if (!live) return
        info = live
        this.#connecting = live.id
      }
      if (keyboardStore.connection) await keyboardStore.resetStore()
      await this.open(info)
    }
    finally {
      this.#connecting = null
    }
  }

  /// Opens a listed device into the keyboard store. Assumes the caller owns
  /// `#connecting` and has already dropped any previous session.
  private async open(info: TransportInfo): Promise<void> {
    this.#failed = this.#failed.filter(id => id !== info.id)
    try {
      const result = await keyboardStore.initStore(await connectWithDeadline(info))
      if (result.isErr()) {
        if (keyboardStore.connection?.phase === 'error') this.fail(result.error, info.id)
        return
      }
      this.#connectedId = info.id
      this.#rebootedDevice = undefined
    }
    catch (e) {
      // A native USB ID lasts only until the keyboard re-enumerates.
      if (info.kind === 'usb' && !info.handle) {
        const devices = await this.scan()
        if (devices && !devices.some(d => d.id === info.id)) {
          toast.error('Keyboard unavailable', 'Choose the keyboard again once it is connected.')
          return
        }
      }
      this.fail(toKeyboardError(e), info.id)
    }
  }

  private fail(error: KeyboardError, id?: string) {
    const help = explainKeyboardError(error)
    toast.error(help.title, help.hint)
    if (id !== undefined) this.#failed.push(id)
  }

  hasFailed(id: string): boolean {
    return this.#failed.includes(id)
  }

  /// Browser path: the picker the browser opens *is* the device list, and it
  /// needs the click that called this to still be the active user gesture.
  /// `hid` reaches a Bluetooth keyboard the OS already bonded; Web Bluetooth
  /// would demand a second pairing and cannot see an established one.
  async pick(kind: 'usb' | 'hid'): Promise<void> {
    if (this.#connecting) return
    this.#connecting = `web-${kind}`
    try {
      // The picker only grants access; the grant then joins the same list every
      // other device comes from, so one device never has two identities.
      const handle = kind === 'hid' ? await requestHidDevice() : await requestUsbDevice()
      savePreference(STAY_DISCONNECTED_KEY, null)
      if (keyboardStore.connection) await keyboardStore.resetStore()
      await this.scan()
      const listed = this.#devices.find(d => d.handle === handle)
      if (listed) {
        this.#connecting = listed.id
        await this.open(listed)
      }
    }
    catch (e) {
      // NotFoundError is the user dismissing the picker, not a failure.
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) {
        this.fail(toKeyboardError(e))
      }
    }
    finally {
      this.#connecting = null
    }
  }

  get browserTransports(): ('usb' | 'hid')[] {
    if (isTauri()) return []
    return [
      ...(canUseWebUsb() ? ['usb' as const] : []),
      ...(canUseWebHid() ? ['hid' as const] : []),
    ]
  }

  async disconnect(): Promise<void> {
    if (!keyboardStore.isDemo) savePreference(STAY_DISCONNECTED_KEY, '1')
    this.#connectedId = null
    this.#rebootedDevice = undefined
    await keyboardStore.disconnect()
  }
}

export const deviceStore = new DeviceStoreClass()
