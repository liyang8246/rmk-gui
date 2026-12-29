import type { ResultAsync } from 'neverthrow'
import type { KeyboardError } from '../stores'
import { describeKeyboardError } from '../stores'
import { toast } from './toast.svelte'

// A trigger alone can swallow a typing key. Keep new rules local until explicitly saved.
export class RuleDraft<T> {
  slot = $state<number | null>(null)
  saving = $state(false)
  value = $derived(this.slot === null ? undefined : this.initial)

  constructor(private initial: T, private write: (slot: number, value: T) => ResultAsync<void, KeyboardError>) {}

  overlay(saved: T[]) {
    return this.slot === null ? saved : saved.map((item, i) => i === this.slot ? this.value! : item)
  }

  edit(slot: number, value: T) {
    if (slot === this.slot) this.value = value
    else void this.write(slot, value).orTee(e => toast.error(describeKeyboardError(e)))
  }

  async create() {
    if (this.slot === null || this.saving) return
    this.saving = true
    const result = await this.write(this.slot, this.value!)
    this.saving = false
    if (result.isOk()) this.slot = null
    else toast.error(describeKeyboardError(result.error))
  }

  remove(slot: number, empty: T, message: string) {
    if (slot === this.slot) {
      this.slot = null
      return
    }
    void this.write(slot, empty).match(
      () => toast.success(message),
      e => toast.error(describeKeyboardError(e)),
    )
  }
}
