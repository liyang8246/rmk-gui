import type { KeyAction } from '../rynk'

export interface KeyEdit {
  layer: number
  row: number
  col: number
  before: KeyAction
  after: KeyAction
}

/// Deep enough to cover a remapping session, shallow enough that the snapshots
/// never grow into something worth persisting.
const DEPTH = 60

/// Edits are written straight to the keyboard, so undo is not a rollback of a
/// draft — it is another write, of the value the key held before. This records
/// what to write; the caller performs it.
///
/// Instantiated per editor, so swapping keyboards cannot leave behind positions
/// that address a different keymap.
export class History {
  readonly #edits: KeyEdit[] = []
  #cursor = $state(0)

  get canUndo() { return this.#cursor > 0 }
  get canRedo() { return this.#cursor < this.#edits.length }

  record(edit: KeyEdit) {
    this.#edits.length = this.#cursor
    this.#edits.push(edit)
    if (this.#edits.length > DEPTH) this.#edits.shift()
    this.#cursor = this.#edits.length
  }

  undo(): KeyEdit | null {
    return this.canUndo ? this.#edits[--this.#cursor]! : null
  }

  redo(): KeyEdit | null {
    return this.canRedo ? this.#edits[this.#cursor++]! : null
  }
}
