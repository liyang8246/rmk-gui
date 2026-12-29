import type { HidKeyCode } from '../rynk'

export type Cell = { code: HidKeyCode, w: number } | { gap: number }

function k(code: HidKeyCode, w = 1): Cell {
  return { code, w }
}

function gap(w: number): Cell {
  return { gap: w }
}

const letters = (s: string) => [...s].map(c => k(c as HidKeyCode))

const keys = (...codes: HidKeyCode[]) => codes.map(code => k(code))
const bottom = (...codes: HidKeyCode[]) => codes.map(code => k(code, 1.25))

export const MAIN_ROWS: Cell[][] = [
  [
    k('Escape'),
    gap(1),
    ...keys('F1', 'F2', 'F3', 'F4'),
    gap(0.5),
    ...keys('F5', 'F6', 'F7', 'F8'),
    gap(0.5),
    ...keys('F9', 'F10', 'F11', 'F12'),
  ],
  [...keys('Grave', 'Kc1', 'Kc2', 'Kc3', 'Kc4', 'Kc5', 'Kc6', 'Kc7', 'Kc8', 'Kc9', 'Kc0', 'Minus', 'Equal'), k('Backspace', 2)],
  [k('Tab', 1.5), ...letters('QWERTYUIOP'), ...keys('LeftBracket', 'RightBracket'), k('Backslash', 1.5)],
  [k('CapsLock', 1.75), ...letters('ASDFGHJKL'), ...keys('Semicolon', 'Quote'), k('Enter', 2.25)],
  [k('LShift', 2.25), ...letters('ZXCVBNM'), ...keys('Comma', 'Dot', 'Slash'), k('RShift', 2.75)],
  [...bottom('LCtrl', 'LGui', 'LAlt'), k('Space', 6.25), ...bottom('RAlt', 'RGui', 'Application', 'RCtrl')],
]

export const NAV_CLUSTER: Cell[][] = [
  keys('PrintScreen', 'ScrollLock', 'Pause'),
  keys('Insert', 'Home', 'PageUp'),
  keys('Delete', 'End', 'PageDown'),
  [gap(3)],
  [gap(1), k('Up'), gap(1)],
  keys('Left', 'Down', 'Right'),
]

// Plus and Enter span two rows, and zero spans two columns.
function pad(code: HidKeyCode, x: number, y: number, w = 1, h = 1) {
  return { code, x, y, w, h }
}

export const NUMPAD = [
  [pad('NumLock', 0, 0), pad('KpSlash', 1, 0), pad('KpAsterisk', 2, 0), pad('KpMinus', 3, 0)],
  [pad('Kp7', 0, 1), pad('Kp8', 1, 1), pad('Kp9', 2, 1), pad('KpPlus', 3, 1, 1, 2)],
  [pad('Kp4', 0, 2), pad('Kp5', 1, 2), pad('Kp6', 2, 2)],
  [pad('Kp1', 0, 3), pad('Kp2', 1, 3), pad('Kp3', 2, 3), pad('KpEnter', 3, 3, 1, 2)],
  [pad('Kp0', 0, 4, 2), pad('KpDot', 2, 4)],
].flat()

export const NUMPAD_UNITS = { w: 4, h: 5 }

export const PICKER_UNIT = 36
export const PICKER_GAP = 3

export function span(units: number): number {
  return units * PICKER_UNIT - PICKER_GAP
}

export function rowWidth(row: Cell[]): number {
  return row.reduce((sum, cell) => sum + ('gap' in cell ? cell.gap : cell.w), 0)
}

export const BOARD_CODES: ReadonlySet<HidKeyCode> = new Set([
  ...[...MAIN_ROWS, ...NAV_CLUSTER]
    .flat()
    .flatMap(cell => 'code' in cell ? [cell.code] : []),
  ...NUMPAD.map(key => key.code),
])
