import type { Image } from './package'
import { equal, hex, verifyImage } from './package'

function address(key: Uint8Array, target: Uint8Array, crc: number): string {
  return [hex(key), hex(target), crc.toString(16)].join('/')
}

async function access(id: string, image?: Image): Promise<Uint8Array | undefined> {
  if (typeof indexedDB === 'undefined') return
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('rmk-firmware', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('images')
    open.onerror = () => reject(open.error)
    open.onblocked = () => resolve(undefined)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('images', image ? 'readwrite' : 'readonly')
        const store = tx.objectStore('images')
        const op = image ? store.put(image.signed.slice(), id) : store.get(id)
        tx.oncomplete = () => resolve(image ? undefined : op.result)
        tx.onabort = () => reject(tx.error)
      }
      catch (err) {
        reject(err)
      }
      finally {
        db.close()
      }
    }
  })
}

export async function cached(key: Uint8Array, target: Uint8Array, crc: number): Promise<Uint8Array | undefined> {
  try {
    const data = await access(address(key, target, crc))
    if (!data) return
    const img = await verifyImage(data, key)
    if (equal(img.target, target) && img.crc32 === crc) return img.raw
  }
  catch {
    // A cache miss must still allow the verified full image.
  }
}

export async function remember(key: Uint8Array, image: Image): Promise<void> {
  await access(address(key, image.target, image.crc32), image).catch(() => {})
}
