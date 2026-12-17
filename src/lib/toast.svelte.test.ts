import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from './toast.svelte'

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    for (const item of toast.items) toast.dismiss(item.id)
    vi.useRealTimers()
  })

  it('dismisses errors after 10 seconds and other messages after 4 seconds', () => {
    toast.error('Cannot restore backup', 'The matrix layouts differ.')
    toast.info('Connected')
    toast.success('Saved')
    toast.warning('Low battery')

    vi.advanceTimersByTime(3999)
    expect(toast.items).toHaveLength(4)
    vi.advanceTimersByTime(1)
    expect(toast.items.map(t => t.type)).toEqual(['error'])
    vi.advanceTimersByTime(5999)
    expect(toast.items).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(toast.items).toHaveLength(0)
  })

  it('deduplicates visible errors and allows a later occurrence', () => {
    toast.error('Connection failed')
    toast.error('Connection failed')
    expect(toast.items).toHaveLength(1)
    vi.advanceTimersByTime(10_000)
    expect(toast.items).toHaveLength(0)
    toast.error('Connection failed')
    expect(toast.items).toHaveLength(1)
    toast.dismiss(toast.items[0]!.id)
    expect(vi.getTimerCount()).toBe(0)
  })
})
