/// `toKeyboardError` keys off the name, so a silent device reads as a dead link
/// rather than an unknown fault.
export function transportError(message: string): Error {
  const e = new Error(message)
  e.name = 'TransportError'
  return e
}

/// Rejects with a TransportError once `ms` elapse without `promise` settling.
export async function withDeadline<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_res, rej) => {
        timer = setTimeout(() => rej(transportError(message)), ms)
      }),
    ])
  }
  finally {
    clearTimeout(timer)
  }
}
