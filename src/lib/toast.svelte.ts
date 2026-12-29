export type ToastType = 'success' | 'warning' | 'error' | 'info'

interface Toast {
  id: number
  type: ToastType
  title: string
  detail?: string
}

const DURATION_MS = 4000
const ERROR_DURATION_MS = 10_000

class ToastStore {
  items = $state<Toast[]>([])

  #seq = 0
  #timers = new Map<number, ReturnType<typeof setTimeout>>()

  #push(type: ToastType, title: string, detail?: string) {
    if (type === 'error' && this.items.some(t => t.title === title && t.detail === detail)) return
    const id = ++this.#seq
    this.items.push({ id, type, title, detail })
    this.#arm(id)
  }

  #arm(id: number) {
    const toast = this.items.find(t => t.id === id)
    if (!toast) return
    const duration = toast.type === 'error' ? ERROR_DURATION_MS : DURATION_MS
    this.#timers.set(id, setTimeout(() => this.dismiss(id), duration))
  }

  success(title: string) { this.#push('success', title) }
  warning(title: string) { this.#push('warning', title) }
  error(title: string, detail?: string) { this.#push('error', title, detail) }
  info(title: string, detail?: string) { this.#push('info', title, detail) }

  dismiss(id: number) {
    clearTimeout(this.#timers.get(id))
    this.#timers.delete(id)
    this.items = this.items.filter(t => t.id !== id)
  }

  hold(id: number) {
    clearTimeout(this.#timers.get(id))
  }

  release(id: number) {
    this.#arm(id)
  }
}

export const toast = new ToastStore()
