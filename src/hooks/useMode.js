import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

const MODE_KEY = 'mode'

function readSavedMode() {
  if (typeof window === 'undefined') return 'engineering'
  const saved = localStorage.getItem(MODE_KEY)
  return saved === 'curious' ? 'curious' : 'engineering'
}

export default function useMode() {
  const [mode, setMode] = useState(readSavedMode)

  useEffect(() => {
    document.documentElement.setAttribute('data-mode', mode)
  }, [mode])

  const toggleMode = useCallback(() => {
    const next = mode === 'engineering' ? 'curious' : 'engineering'
    const apply = () => { document.documentElement.setAttribute('data-mode', next); localStorage.setItem(MODE_KEY, next); flushSync(() => setMode(next)) }
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply)
      else apply()
  }, [mode])

  return { mode, toggleMode }
}
