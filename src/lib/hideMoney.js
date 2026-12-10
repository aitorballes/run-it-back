// Incognito mode: hides results and bankroll amounts (like banking apps). Saved per device.
import { useCallback, useEffect, useState } from 'react'

const KEY = 'hideMoney'
const EVENT = 'hidemoneychange'

export const MASK = '•••••'

function read() {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function useHideMoney() {
  const [hidden, setHidden] = useState(read)

  // Keep every mounted component (and other tabs) in step
  useEffect(() => {
    const sync = () => setHidden(read())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const toggle = useCallback(() => {
    try { localStorage.setItem(KEY, read() ? '0' : '1') } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event(EVENT))
  }, [])

  return [hidden, toggle]
}
