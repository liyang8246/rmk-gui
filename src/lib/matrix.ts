import type { HidKeyCode, MatrixState } from '../rynk'

const KEYBOARD_CODES: Partial<Record<HidKeyCode, string>> = {
  Dot: 'Period',
  Grave: 'Backquote',
  LeftBracket: 'BracketLeft',
  RightBracket: 'BracketRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  LCtrl: 'ControlLeft',
  RCtrl: 'ControlRight',
  LShift: 'ShiftLeft',
  RShift: 'ShiftRight',
  LAlt: 'AltLeft',
  RAlt: 'AltRight',
  LGui: 'MetaLeft',
  RGui: 'MetaRight',
  KpSlash: 'NumpadDivide',
  KpAsterisk: 'NumpadMultiply',
  KpMinus: 'NumpadSubtract',
  KpPlus: 'NumpadAdd',
  KpDot: 'NumpadDecimal',
  Application: 'ContextMenu',
}

export function demoKeyboardCode(hid: HidKeyCode): string {
  if (/^[A-Z]$/.test(hid)) return `Key${hid}`
  if (/^Kc\d$/.test(hid)) return `Digit${hid[2]}`
  return KEYBOARD_CODES[hid] ?? hid.replace(/^Kp/, 'Numpad')
}

export function sameMatrix(previous: MatrixState | null, next: MatrixState): boolean {
  const a = previous?.pressed_bitmap
  const b = next.pressed_bitmap
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/// The matrix bitmap is row-major: each row occupies `ceil(cols / 8)` bytes,
/// bit 0 of a row's first byte is column 0. Decoded to `"row,col"` keys, the
/// same cell format the board keys its keycaps by.
export function pressedCells(state: MatrixState, rows: number, cols: number): Set<string> {
  const bytesPerRow = (cols + 7) >> 3
  const bitmap = state.pressed_bitmap
  const pressed = new Set<string>()
  for (let row = 0; row < rows; row++) {
    const rowBase = row * bytesPerRow
    for (let byteIdx = 0; byteIdx < bytesPerRow; byteIdx++) {
      let byte = bitmap[rowBase + byteIdx] ?? 0
      if (!byte) continue
      const colBase = byteIdx << 3
      while (byte) {
        const lsb = byte & -byte
        const col = colBase + (31 - Math.clz32(lsb))
        if (col < cols) pressed.add(`${row},${col}`)
        byte ^= lsb
      }
    }
  }
  return pressed
}
