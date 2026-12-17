import { describe, expect, it } from 'vitest'
import { demoKeyboardCode, pressedCells, sameMatrix } from './matrix'

it('matches demo bindings to browser key positions, including the keypad and modifier side', () => {
  expect(demoKeyboardCode('W')).toBe('KeyW')
  expect(demoKeyboardCode('Dot')).toBe('Period')
  expect(demoKeyboardCode('Kc1')).toBe('Digit1')
  expect(demoKeyboardCode('Kp1')).toBe('Numpad1')
  expect(demoKeyboardCode('RCtrl')).toBe('ControlRight')
  expect(demoKeyboardCode('Enter')).toBe('Enter')
})

it('skips identical matrix samples but detects the first sample, presses, and releases', () => {
  const idle = { pressed_bitmap: [0, 0] }
  const held = { pressed_bitmap: [0, 128] }
  expect(sameMatrix(null, idle)).toBe(false)
  expect(sameMatrix(idle, { pressed_bitmap: [0, 0] })).toBe(true)
  expect(sameMatrix(idle, held)).toBe(false)
  expect(sameMatrix(held, idle)).toBe(false)
  expect(sameMatrix(idle, { pressed_bitmap: [0] })).toBe(false)
})

describe('pressedCells', () => {
  it('decodes bit 0 as column 0, row-major', () => {
    // 2 rows × 10 cols → 2 bytes per row.
    const state = { pressed_bitmap: [0b0000_0101, 0b0000_0010, 0b0000_0000, 0b0000_0001] }
    expect(pressedCells(state, 2, 10)).toEqual(new Set(['0,0', '0,2', '0,9', '1,8']))
  })

  it('treats a short bitmap as nothing pressed', () => {
    expect(pressedCells({ pressed_bitmap: [] }, 2, 10)).toEqual(new Set())
  })
})
