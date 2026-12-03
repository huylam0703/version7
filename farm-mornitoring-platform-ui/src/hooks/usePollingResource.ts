import { useCallback, useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '../api/errorHandler'

export function usePollingResource<T>(key: string, loader: (signal: AbortSignal) => Promise<T>, delay = 8000) {
  const [snapshot, setSnapshot] = useState<{ key: string; data: T | null; error: string; loaded: boolean }>({ key, data: null, error: '', loaded: false })
  const refreshRef = useRef<(() => Promise<void>) | null>(null)

  useEffect(() => {
    let disposed = false
    let timer: number | undefined
    let inFlight: Promise<void> | null = null
    let queued = false
    const controller = new AbortController()
    const refresh = (): Promise<void> => {
      if (disposed) return Promise.resolve()
      if (inFlight) { queued = true; return inFlight }
      if (timer) window.clearTimeout(timer)
      inFlight = (async () => {
        try {
          const data = await loader(controller.signal)
          if (!disposed) setSnapshot({ key, data, error: '', loaded: true })
        } catch (cause) {
          if (!disposed) setSnapshot(current => ({
            key, data: current.key === key ? current.data : null,
            loaded: current.key === key && current.loaded, error: getErrorMessage(cause),
          }))
        } finally {
          inFlight = null
          if (!disposed && (delay > 0 || queued)) {
            const nextDelay = queued ? 0 : delay
            queued = false
            timer = window.setTimeout(() => { void refresh() }, nextDelay)
          }
        }
      })()
      return inFlight
    }
    refreshRef.current = refresh
    void refresh()
    return () => {
      disposed = true
      controller.abort()
      if (timer) window.clearTimeout(timer)
      if (refreshRef.current === refresh) refreshRef.current = null
    }
  }, [key, loader, delay])

  const refresh = useCallback(async () => { await refreshRef.current?.() }, [])
  const current = snapshot.key === key ? snapshot : { data: null, error: '', loaded: false }
  return { ...current, loading: !current.loaded && !current.error, refresh }
}
