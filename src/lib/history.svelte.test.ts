import type { KeyEdit } from './history.svelte'
import { expect, it } from 'vitest'
import { History } from './history.svelte'

function edit(col: number): KeyEdit {
  return { row: 0, col, variant: 0, layer: 0, before: 'No', after: 'Transparent' }
}

it('keeps the latest sixty edits in order across undo and redo', () => {
  const history = new History()
  expect(history.undo()).toBeNull()
  for (let i = 0; i < 80; i++) history.record(edit(i))
  expect(history.canRedo).toBe(false)
  for (let i = 79; i >= 20; i--) expect(history.undo()).toEqual(edit(i))
  expect(history.canUndo).toBe(false)
  for (let i = 20; i < 80; i++) expect(history.redo()).toEqual(edit(i))
  expect(history.redo()).toBeNull()
})

it('discards redo history on a new edit', () => {
  const history = new History()
  history.record(edit(1))
  history.record(edit(2))
  history.undo()
  expect(history.canRedo).toBe(true)
  history.record(edit(3))
  expect(history.redo()).toBeNull()
  expect(history.undo()).toEqual(edit(3))
  expect(history.undo()).toEqual(edit(1))
})
