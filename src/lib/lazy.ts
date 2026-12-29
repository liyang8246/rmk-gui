export function lazy<T>(load: () => Promise<T>) {
  let value: T | undefined
  let promise: Promise<T> | undefined
  return {
    get current() {
      return value
    },
    load() {
      promise ??= load().then((resolved) => {
        value = resolved
        return resolved
      }).catch((error) => {
        promise = undefined
        throw error
      })
      return promise
    },
  }
}
