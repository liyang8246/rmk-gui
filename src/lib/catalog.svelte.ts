import type { HidKeyCode } from '../rynk'
import { keycodeTables } from '../rynk'
import { STATIC_HID_CODES } from './static-hid'

class CatalogState {
  hid = $state.raw<readonly HidKeyCode[]>([])

  loadDemo() {
    if (!this.hid.length) this.hid = STATIC_HID_CODES
  }

  async load() {
    if (this.hid.length && this.hid !== STATIC_HID_CODES) return
    this.hid = (await keycodeTables()).hid
  }
}

export const catalog = new CatalogState()
