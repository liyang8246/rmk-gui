import type { RynkError } from '../../rynk'

export type KeyboardError
  = | { type: 'rynk', code: RynkError }
    | { type: 'transport', cause: unknown }
    | { type: 'invalid', cause: string }
    | { type: 'unknown', cause: unknown }

export interface KeyboardErrorHelp {
  title: string
  hint?: string
}

export const RYNK_ERROR_CODES: Record<RynkError, KeyboardErrorHelp> = {
  Busy: { title: 'Keyboard busy', hint: 'Try again.' },
  Internal: { title: 'The keyboard couldn’t complete this action', hint: 'Restart the keyboard and try again.' },
  Invalid: { title: 'This setting isn’t valid for this keyboard' },
  Locked: { title: 'Keyboard locked', hint: 'Select the lock icon in the sidebar to unlock.' },
  Malformed: { title: 'The keyboard couldn’t read the request', hint: 'Reconnect and try again.' },
  NotReady: { title: 'The keyboard isn’t ready', hint: 'Try again in a moment.' },
  StorageFault: { title: 'The keyboard couldn’t access its saved settings' },
  Unimplemented: { title: 'This keyboard doesn’t support that action' },
  UnknownCmd: { title: 'This keyboard doesn’t support that action', hint: 'Check for a firmware update.' },
}

const REJECTED_RE = /^device rejected (\w+)$/
const TRANSPORT_NAMES: readonly string[] = ['Disconnected', 'TransportError']

const RYNK_ERROR_NAMES = new Set<string>(Object.keys(RYNK_ERROR_CODES))

function isRynkError(s: string): s is RynkError {
  return RYNK_ERROR_NAMES.has(s)
}

export function toKeyboardError(e: unknown): KeyboardError {
  // Tauri commands reject with the Rust error as a bare string; wrap it so
  // every later match — and the user-facing hint — works on one shape.
  if (typeof e === 'string') e = new Error(e)
  if (!(e instanceof Error)) return { type: 'unknown', cause: e }
  if (e.message === 'link closed' || TRANSPORT_NAMES.includes(e.name)) {
    return { type: 'transport', cause: e }
  }
  const reject = REJECTED_RE.exec(e.message)
  if (reject && isRynkError(reject[1]!)) {
    return { type: 'rynk', code: reject[1] }
  }
  if (isRynkError(e.message)) {
    return { type: 'rynk', code: e.message }
  }
  return { type: 'unknown', cause: e }
}

function describeInvalid(cause: string): string {
  if (cause === 'not connected') return 'Connect your keyboard first.'
  if (cause === 'device has no BLE') return 'This keyboard doesn’t support Bluetooth.'
  if (cause.startsWith('keymap')) return 'The keymap doesn’t match this keyboard.'
  if (cause.endsWith('out of range')) return 'This setting isn’t available on this keyboard.'
  return cause
}

export function describeKeyboardError(e: KeyboardError): string {
  switch (e.type) {
    case 'rynk': {
      const { title, hint } = RYNK_ERROR_CODES[e.code]
      return hint ? `${title}. ${hint}` : title
    }
    case 'transport':
      return 'Connection lost. Reconnect your keyboard.'
    case 'invalid':
      return describeInvalid(e.cause)
    case 'unknown':
      return 'Couldn’t complete this action. Try again.'
  }
}

/// The shapes an occupied or unreachable device fails an open with: WebUSB
/// throws NetworkError/InvalidStateError, WebHID NotAllowedError, and the
/// native USB and BLE stacks report busy/denied in prose — macOS says
/// "exclusive access" (kIOReturnExclusiveAccess) when another app holds the
/// vendor interface claim.
const OPEN_FAILED_NAMES: readonly string[] = ['NetworkError', 'InvalidStateError', 'NotAllowedError']
const OPEN_FAILED_RE = /\bbusy\b|in use|access denied|permission|exclusive access/i

export function explainKeyboardError(e: KeyboardError): KeyboardErrorHelp {
  switch (e.type) {
    case 'rynk':
      return RYNK_ERROR_CODES[e.code]
    case 'transport':
      if (e.cause instanceof Error && e.cause.message.includes('timed out')) {
        return {
          title: 'The keyboard didn’t respond',
          hint: 'It may not be running RMK firmware, or another app is holding the connection.',
        }
      }
      return {
        title: 'Connection lost',
        hint: 'Reconnect your keyboard over USB or Bluetooth.',
      }
    case 'invalid':
      return { title: describeInvalid(e.cause) }
    case 'unknown':
      if (!(e.cause instanceof Error)) return { title: 'Connection failed' }
      if (e.cause.name === 'VersionMismatch') {
        return { title: 'Firmware and app versions don’t match', hint: 'Update RMK GUI or the keyboard firmware.' }
      }
      if (OPEN_FAILED_NAMES.includes(e.cause.name) || OPEN_FAILED_RE.test(e.cause.message)) {
        return {
          title: 'Couldn’t open the device',
          hint: 'Another app may be using the keyboard. Close it and try again.',
        }
      }
      return { title: 'Connection failed', hint: 'Check the keyboard connection and try again.' }
  }
}
