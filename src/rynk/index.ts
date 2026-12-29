import type { JsByteLink } from './core'
import type { TauriByteLink } from './tauri'
import type { WebHidLink, WebUsbLink } from './web'
import { isTauri } from '@tauri-apps/api/core'

export type ByteLink = TauriByteLink | WebUsbLink | WebHidLink

export interface ConnectedDevice {
  link: ByteLink
  label: string
}

export interface TransportInfo {
  kind: 'usb' | 'ble' | 'tcp' | 'hid'
  /// Distinguishes rows and their live sessions.
  id: string
  // WebHID has no serial number, so only USB can identify a replacement handle.
  reconnectKey?: string
  label: string
  connect: () => Promise<ConnectedDevice>
  /// Web only: the `USBDevice`/`HIDDevice` this entry stands for. Neither API
  /// gives a device an id, so the object itself is the identity — it lets a
  /// freshly granted handle be matched back to its row in the list.
  handle?: USBDevice | HIDDevice
}

const browserIds = new WeakMap<USBDevice | HIDDevice, string>()
let nextBrowserId = 0

function browserId(device: USBDevice | HIDDevice): string {
  const known = browserIds.get(device)
  if (known !== undefined) return known
  const id = `web:${++nextBrowserId}`
  browserIds.set(device, id)
  return id
}

export function canUseWebHid(): boolean {
  return typeof navigator !== 'undefined' && 'hid' in navigator
}

export function canUseWebUsb(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator
}

export async function requestHidDevice(): Promise<HIDDevice> {
  const { requestHidDevice: request } = await import('./web')
  return request()
}

export async function requestUsbDevice(): Promise<USBDevice> {
  const { requestUsbDevice: request } = await import('./web')
  return request()
}

export async function closeAllSessions(): Promise<void> {
  if (!isTauri()) return
  const { closeAllSessions: close } = await import('./tauri')
  return close()
}

/// Devices reachable without a user gesture. Native builds enumerate the
/// transports directly; the browser offers what the user has already granted.
export async function discover(onBleUnavailable?: () => void): Promise<TransportInfo[]> {
  if (!isTauri()) {
    if (!canUseWebUsb() && !canUseWebHid()) return []
    const { grantedHidDevices, grantedUsbDevices, hidLabel, openHid, openUsb, usbLabel } = await import('./web')
    const [usbs, hids] = await Promise.all([grantedUsbDevices(), grantedHidDevices()])
    return [
      ...usbs.map(device => ({
        kind: 'usb' as const,
        id: browserId(device),
        reconnectKey: device.serialNumber && device.serialNumber !== 'rynk:RMK'
          ? ['usb', device.vendorId, device.productId, device.serialNumber].join(':')
          : undefined,
        label: usbLabel(device),
        connect: () => openUsb(device),
        handle: device,
      })),
      ...hids.map(device => ({
        kind: 'hid' as const,
        id: browserId(device),
        label: hidLabel(device),
        connect: () => openHid(device),
        handle: device,
      })),
    ]
  }
  const { connectBle, connectTcp, connectUsb, discoverBle, discoverTcp, discoverUsb } = await import('./tauri')
  const [usbs, bles, tcps] = await Promise.all([
    discoverUsb().catch(() => []),
    discoverBle().catch(() => {
      onBleUnavailable?.()
      return []
    }),
    discoverTcp().catch(() => []),
  ])
  return [
    ...usbs.map(u => ({ kind: 'usb' as const, id: u.id, label: u.name, connect: () => connectUsb(u.id, u.name) })),
    ...bles.map((b) => {
      const label = b.name ?? b.id
      return { kind: 'ble' as const, id: b.id, label, connect: () => connectBle(b.id, label) }
    }),
    ...tcps.map((t) => {
      return { kind: 'tcp' as const, id: t.addr, label: t.name, connect: () => connectTcp(t.addr, t.name) }
    }),
  ]
}

export async function connectClient(
  link: JsByteLink,
  options?: Parameters<typeof import('./core')['connectClient']>[1],
) {
  const { connectClient: connect } = await import('./core')
  return connect(link, options)
}

export async function keycodeTables(wasm?: BufferSource) {
  const { keycodeTables: load } = await import('./core')
  return load(wasm)
}

export type { JsByteLink } from './core'
export { withDeadline } from './deadline'
export type * from './wasm/rynk_wasm.js'
