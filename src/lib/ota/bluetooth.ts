import type { OtaTransport } from './update'

const service = '10900067-537f-4f0a-9b55-929e271f61ab'
const input = '80f9319b-0c74-43a5-9738-c59d6dda3db9'
const output = '19802524-6f90-4346-93c2-63dbc509ab55'

interface Characteristic extends EventTarget {
  value?: DataView
  startNotifications: () => Promise<unknown>
  writeValueWithoutResponse: (bytes: Uint8Array<ArrayBuffer>) => Promise<void>
}

interface BluetoothDevice extends EventTarget {
  id: string
  gatt?: {
    connect: () => Promise<{
      getPrimaryService: (uuid: string) => Promise<{ getCharacteristic: (uuid: string) => Promise<Characteristic> }>
    }>
    disconnect: () => void
  }
}

function bluetooth() {
  if (typeof navigator === 'undefined') return
  return (navigator as Navigator & {
    bluetooth?: {
      requestDevice: (options: { filters: { name: string }[], optionalServices: string[] }) => Promise<BluetoothDevice>
    }
  }).bluetooth
}

export function canRequestBle() {
  return !!bluetooth()?.requestDevice
}

export async function requestBle(name: string): Promise<OtaTransport> {
  const api = bluetooth()
  if (!api) throw new Error('Use a browser with Web Bluetooth or the desktop app.')
  const device = await api.requestDevice({ filters: [{ name }], optionalServices: [service] })
  const gatt = device.gatt
  if (!gatt) throw new Error('Bluetooth GATT is unavailable.')
  return {
    kind: 'ble',
    label: name,
    id: device.id,
    async connect() {
      const controller = new AbortController()
      const { signal } = controller
      const close = async () => {
        controller.abort()
        gatt.disconnect()
      }
      try {
        const server = await gatt.connect()
        const rynk = await server.getPrimaryService(service)
        const incoming = await rynk.getCharacteristic(input)
        const outgoing = await rynk.getCharacteristic(output)
        const reader = new ReadableStream<Uint8Array>({
          start(stream) {
            device.addEventListener('gattserverdisconnected', () => controller.abort(), { signal })
            signal.addEventListener('abort', () => stream.close(), { once: true })
            incoming.addEventListener('characteristicvaluechanged', () => {
              const view = incoming.value
              if (view) stream.enqueue(new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice())
            }, { signal })
          },
        }).getReader()
        await incoming.startNotifications()
        return {
          link: {
            label: name,
            close,
            async send(frame) {
              for (let i = 0; i < frame.length; i += 244)
                await outgoing.writeValueWithoutResponse(frame.slice(i, i + 244))
            },
            async recv() {
              return (await reader.read()).value ?? new Uint8Array(0)
            },
          },
        }
      }
      catch (err) {
        await close()
        throw err
      }
    },
  }
}
