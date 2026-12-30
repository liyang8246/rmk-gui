import type { KeyAction } from '../rynk'

export interface KeyEdit {
  variant: number
  layer: number
  row: number
  col: number
  before: KeyAction
  after: KeyAction
}

const DEPTH = 60

// Pending writes outlive page navigation, but never the device snapshot.
export class History {
  writes = $state(0)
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
