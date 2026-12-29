// Svelte's await block renders a cached component synchronously on subsequent visits.
export function lazy<T>(load: () => Promise<T>) {
  let cached: T | Promise<T> | undefined
  return (): T | Promise<T> => cached ??= load().then(value => (cached = value)).catch((error) => {
    cached = undefined
    throw error
  })
}
