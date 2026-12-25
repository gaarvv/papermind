import { useCallback, useEffect, useState } from 'react'
import { ping } from './api'

const SLOW_AFTER = 2500
const RETRY_EVERY = 3000
const GIVE_UP_AFTER = 180_000

/**
 * Free hosting puts the server to sleep, and waking it takes about a minute.
 * Returns the state ('connecting' | 'waking' | 'ready' | 'down') and a retry function.
 */
export function useServer() {
  const [status, setStatus] = useState('connecting')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    const started = Date.now()
    setStatus('connecting')
    const slow = setTimeout(() => setStatus('waking'), SLOW_AFTER)

    async function connect() {
      while (!stopped) {
        const ok = await ping()
        if (stopped) return
        if (ok || Date.now() - started > GIVE_UP_AFTER) {
          clearTimeout(slow)
          setStatus(ok ? 'ready' : 'down')
          return
        }
        await new Promise(resolve => setTimeout(resolve, RETRY_EVERY))
      }
    }
    connect()

    return () => {
      stopped = true
      clearTimeout(slow)
    }
  }, [attempt])

  const retry = useCallback(() => setAttempt(n => n + 1), [])
  return { status, retry }
}
