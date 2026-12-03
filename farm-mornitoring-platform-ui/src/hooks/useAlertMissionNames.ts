import { useEffect, useState } from 'react'
import { missionApi } from '../api/operator/missionApi'
import { alertMissionId } from '../utils/alertPresentation'

export function useAlertMissionNames(items: { message?: string; missionId?: string }[], scope = '') {
  const [state, setState] = useState<{ scope: string; names: Record<string, string> }>({ scope, names: {} })
  const names = state.scope === scope ? state.names : {}
  const key = JSON.stringify([...new Set(items.map(item => alertMissionId(item.message, item.missionId)).filter((id): id is string => !!id))].sort())
  useEffect(() => {
    const controller = new AbortController()
    const missing = (JSON.parse(key) as string[]).filter(id => !names[id.toLowerCase()])
    if (!missing.length) return
    void Promise.allSettled(missing.map(id => missionApi.get(id, controller.signal))).then(results => {
      if (controller.signal.aborted) return
      const resolved: Record<string, string> = {}
      results.forEach((result, index) => {
        resolved[missing[index].toLowerCase()] = result.status === 'fulfilled' && result.value.name
          ? result.value.name : 'Chưa tải được tên nhiệm vụ'
      })
      setState(previous => ({ scope, names: { ...(previous.scope === scope ? previous.names : {}), ...resolved } }))
    })
    return () => controller.abort()
    // Lookups are cached per mounted page/scope; polling the same rows must not refetch names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scope])
  return names
}
