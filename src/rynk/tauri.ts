import type { ConnectedDevice } from './index'
import { Channel, invoke } from '@tauri-apps/api/core'

const RECEIVE_WINDOW = 16

function toBytes(data: ArrayBuffer | number[]): Uint8Array {
  return data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data)
}

export class TauriByteLink {
  private closed = false

  // Refill only when a reader has consumed the previous window, including delayed IPC messages.
  private reader = new ReadableStream<Uint8Array>({
    pull: controller => new Promise<void>((resolve, reject) => {
      let left = RECEIVE_WINDOW
      const channel = new Channel<ArrayBuffer | number[]>((raw) => {
        const bytes = toBytes(raw)
        if (!this.closed) {
          if (bytes.length) controller.enqueue(bytes)
          else controller.close()
        }
        if (!bytes.length || --left === 0) resolve()
      })
      void invoke('rynk_stream', { session: this.sessionId, channel, count: RECEIVE_WINDOW }).catch(reject)
    }),
  }, { highWaterMark: 0 }).getReader()

  constructor(private sessionId: string, readonly label: string) {}

  async send(frame: Uint8Array): Promise<void> {
    await invoke('rynk_send', frame, { headers: { 'x-rynk-session': this.sessionId } })
  }

  async recv(): Promise<Uint8Array> {
    const { value } = await this.reader.read()
    return value ?? new Uint8Array()
  }

  async close(): Promise<void> {
    this.closed = true
    void this.reader.cancel().catch(() => {})
    await invoke('rynk_close', { session: this.sessionId })
  }
}

interface UsbDeviceInfo { id: string, name: string }
interface BleDeviceInfo { id: string, name: string | null }
interface TcpDeviceInfo { addr: string, name: string }

export async function discoverUsb(): Promise<UsbDeviceInfo[]> {
  return invoke<UsbDeviceInfo[]>('rynk_discover_usb')
}

export async function discoverBle(): Promise<BleDeviceInfo[]> {
  return invoke<BleDeviceInfo[]>('rynk_discover_ble')
}

export async function discoverTcp(): Promise<TcpDeviceInfo[]> {
  return invoke<TcpDeviceInfo[]>('rynk_discover_tcp')
}

export async function connectUsb(id: string, label: string): Promise<ConnectedDevice> {
  const session = await invoke<string>('rynk_connect_usb', { id })
  return { link: new TauriByteLink(session, label), label }
}

export async function connectBle(id: string, label: string): Promise<ConnectedDevice> {
  const session = await invoke<string>('rynk_connect_ble', { id })
  return { link: new TauriByteLink(session, label), label }
}

export async function closeAllSessions(): Promise<void> {
  await invoke('rynk_close_all')
}

export async function connectTcp(addr: string, label: string): Promise<ConnectedDevice> {
  const session = await invoke<string>('rynk_connect_tcp', { addr })
  return { link: new TauriByteLink(session, label), label }
}
