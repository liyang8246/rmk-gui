export function transportError(message: string): Error {
  const e = new Error(message)
  e.name = 'TransportError'
  return e
}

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
