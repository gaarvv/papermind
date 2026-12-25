const KEY = 'papermind-session'

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

let fallback = null

/**
 * The ID that keeps this browser's documents separate from everyone else's.
 * It works like a password for them, so it must be random and never shown.
 */
export function getSessionId() {
  try {
    let id = localStorage.getItem(KEY)
    if (!id) {
      id = randomId()
      localStorage.setItem(KEY, id)
    }
    return id
  } catch {
    // Storage can be blocked. The session then lasts until the page reloads.
    fallback ??= randomId()
    return fallback
  }
}
