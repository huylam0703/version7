import axiosClient from '../axiosClient'
import type { Mission } from '../../types'
import type { MissionApiResponse, MissionPageDto } from '../../types/mission'

// Read mission references in pages, without fetching device names again.
export async function listAlertMissions(signal?: AbortSignal) {
  const items: Pick<Mission, 'id' | 'name' | 'farmId'>[] = []
  let page = 0
  let totalPages = 1
  while (page < totalPages) {
    const { data } = await axiosClient.get<MissionApiResponse<MissionPageDto>>('/v1/missions', {
      params: { page, size: 100 }, signal,
    })
    if (!Array.isArray(data.result?.content)) throw new Error('Danh sách mission không hợp lệ')
    items.push(...data.result.content.map(item => ({ id: item.missionId, name: item.name, farmId: item.farmId })))
    totalPages = data.result.totalPages
    page++
  }
  return items
}
