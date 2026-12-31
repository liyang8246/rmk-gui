import { describe, expect, it } from 'vitest'
import { describeKeyboardError, explainKeyboardError, RYNK_ERROR_CODES, toKeyboardError } from './errors'

function named(name: string, message: string): Error {
  const e = new Error(message)
  e.name = name
  return e
}

describe('toKeyboardError', () => {
  it('maps every rynk rejection code, including Busy', () => {
    // Read off the source of truth: a new upstream variant lands here, not in a
    // literal that silently goes stale.
    const codes = Object.keys(RYNK_ERROR_CODES)
    expect(codes).toContain('Busy')
    for (const code of codes) {
      expect(toKeyboardError(named('Rejected', `device rejected ${code}`)))
        .toEqual({ type: 'rynk', code })
    }
  })

  it('maps a bare code in the message', () => {
    expect(toKeyboardError(new Error('Locked'))).toEqual({ type: 'rynk', code: 'Locked' })
  })

  it('maps link death to transport', () => {
    expect(toKeyboardError(new Error('link closed')).type).toBe('transport')
    expect(toKeyboardError(named('Disconnected', 'gone')).type).toBe('transport')
    expect(toKeyboardError(named('TransportError', 'io')).type).toBe('transport')
  })

  it('falls back to unknown', () => {
    expect(toKeyboardError(named('Rejected', 'device rejected Nonsense')).type).toBe('unknown')
    expect(toKeyboardError('a string').type).toBe('unknown')
    expect(toKeyboardError(new Error('something else')).type).toBe('unknown')
  })
})

describe('describeKeyboardError', () => {
  it('uses the same actionable message for a busy keyboard on native and web', () => {
    for (const error of ['device rejected Busy', named('Rejected', 'device rejected Busy'), new Error('Busy')]) {
      expect(describeKeyboardError(toKeyboardError(error))).toBe('Keyboard busy. Try again.')
    }
  })

  it('keeps rejection codes out of messages and hints', () => {
    for (const code of Object.keys(RYNK_ERROR_CODES)) {
      const error = toKeyboardError(named('Rejected', `device rejected ${code}`))
      const text = describeKeyboardError(error)
      const { title, hint } = explainKeyboardError(error)
      for (const message of [text, title, hint ?? '']) {
        expect(message).not.toContain('device rejected')
        expect(message).not.toContain(code)
      }
    }
  })

  it('points a locked rejection at the unlock flow', () => {
    expect(describeKeyboardError({ type: 'rynk', code: 'Locked' }))
      .toBe('Keyboard locked. Select the lock icon in the sidebar to unlock.')
  })

  it('gives the next step without exposing transport or validation details', () => {
    expect(describeKeyboardError({ type: 'transport', cause: new Error('x') })).toBe('Connection lost. Reconnect your keyboard.')
    expect(describeKeyboardError({ type: 'invalid', cause: 'not connected' })).toBe('Connect your keyboard first.')
    expect(describeKeyboardError({ type: 'unknown', cause: new Error('boom') })).toBe('Couldn’t complete this action. Try again.')
    expect(describeKeyboardError({ type: 'invalid', cause: 'ble profile 3 out of range' })).toBe('This setting isn’t available on this keyboard.')
    expect(describeKeyboardError({ type: 'invalid', cause: 'device has no BLE' })).toBe('This keyboard doesn’t support Bluetooth.')
    expect(describeKeyboardError({ type: 'invalid', cause: 'keymap: 3 layers, expected 2' })).toBe('The keymap doesn’t match this keyboard.')
    expect(describeKeyboardError({ type: 'invalid', cause: 'Macros are read-only' })).toBe('Macros are read-only')
    expect(describeKeyboardError({ type: 'unknown', cause: 42 })).toBe('Couldn’t complete this action. Try again.')
  })
})

describe('explainKeyboardError', () => {
  it('reads a probe timeout as a keyboard that never answered', () => {
    // Both deadlines say 'timed out': the version probe and the open guard.
    for (const message of ['version probe timed out', 'connect timed out']) {
      const help = explainKeyboardError(toKeyboardError(named('TransportError', message)))
      expect(help.title).toBe('The keyboard didn’t respond')
      expect(help.hint).toContain('RMK firmware')
    }
  })

  it('reads a mid-session death as a lost connection', () => {
    const help = explainKeyboardError({ type: 'transport', cause: new Error('link closed') })
    expect(help.title).toBe('Connection lost')
  })

  it('reads the open failures every stack reports as a busy device', () => {
    // WebUSB and WebHID fail an occupied open with a DOMException name; the
    // native USB and BLE stacks say busy/denied in prose.
    const causes = [
      named('NetworkError', 'Unable to claim interface.'),
      named('InvalidStateError', 'The device is already open.'),
      named('NotAllowedError', 'Failed to open the device.'),
      new Error('Resource busy'),
      new Error('Access denied'),
      // macOS kIOReturnExclusiveAccess, verbatim from nusb — and as the bare
      // string a Tauri command rejection actually delivers it as.
      new Error('claim_interface: could not open interface for exclusive access (error 0xe00002c5)'),
      'transport error at claim_interface: could not open interface for exclusive access (error 0xe00002c5)',
    ]
    for (const cause of causes) {
      const help = explainKeyboardError(toKeyboardError(cause))
      expect(help.title).toBe('Couldn’t open the device')
      expect(help.hint).toContain('Another app')
    }
  })

  it('explains how to resolve a version mismatch', () => {
    const message = 'protocol version mismatch: firmware speaks v0.2, this tool speaks v0.3. Update the firmware or the tool so both speak the same version.'
    const help = explainKeyboardError(toKeyboardError(named('VersionMismatch', message)))
    expect(help).toEqual({ title: 'Firmware and app versions don’t match', hint: 'Build the keyboard firmware from RMK’s main branch, or update RMK GUI.' })
  })

  it('keeps unknown native and web error details out of connection hints', () => {
    for (const cause of ['boom', new Error('boom')]) {
      const error = toKeyboardError(cause)
      expect(error).toMatchObject({ type: 'unknown', cause: { message: 'boom' } })
      expect(explainKeyboardError(error)).toEqual({ title: 'Connection failed', hint: 'Check the keyboard connection and try again.' })
    }
    expect(explainKeyboardError({ type: 'unknown', cause: 42 })).toEqual({ title: 'Connection failed' })
  })

  it('provides a next step when the keyboard is locked', () => {
    const help = explainKeyboardError({ type: 'rynk', code: 'Locked' })
    expect(help.hint).toContain('unlock')
  })

  it('reads NotReady as a device that is not ready, not a rejection', () => {
    // The request was valid and may be taken later, so `rejected NotReady` would
    // send the user looking for something wrong with what the app asked for.
    const help = explainKeyboardError(toKeyboardError(named('Rejected', 'device rejected NotReady')))
    expect(help.title).toBe('The keyboard isn’t ready')
    expect(help.hint).not.toContain('NotReady')
  })
})
