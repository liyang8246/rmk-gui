import type { HidKeyCode } from '../rynk'
import type { HidTable } from './hid-table'
import { keycodeTables } from '../rynk'
import { EMPTY_HID_TABLE, hidTable } from './hid-table'
import { STATIC_HID_CODES, STATIC_HID_VALUES } from './static-hid'

/// The firmware's own keycode table, fetched once from the wasm core. Demo mode
/// uses the matching pre-extracted static table to avoid instantiating WASM.
class CatalogState {
  hid = $state.raw<readonly HidKeyCode[]>([])
  #values: Uint8Array | null = null
  #table: HidTable | null = null
  #fromWasm = false

  get table(): HidTable {
    if (!this.#table) {
      this.#table = this.#values && this.hid.length
        ? hidTable(this.hid, this.#values)
        : EMPTY_HID_TABLE
    }
    return this.#table
  }

  loadDemo() {
    if (this.hid.length) return
    this.hid = STATIC_HID_CODES
    this.#values = STATIC_HID_VALUES
    this.#table = null
  }

  async load() {
    if (this.#fromWasm && this.hid.length) return
    const { hid, hidValues } = await keycodeTables()
    this.hid = hid
    this.#values = hidValues
    this.#table = null
    this.#fromWasm = true
  }
}

export const catalog = new CatalogState()
