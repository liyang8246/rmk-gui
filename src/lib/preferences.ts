// Site storage can be blocked or full. The stores still hold the current preferences.
export function preference(key: string) {
  try {
    return localStorage.getItem(key)
  }
  catch {
    return null
  }
}

export function savePreference(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  }
  catch {}
}
