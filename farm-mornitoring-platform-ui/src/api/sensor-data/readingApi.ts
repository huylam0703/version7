import axiosClient from '../axiosClient'
import type { ReadingFilter, ReadingPage, TimePoint } from '../../types/reading'
import { assessReadingQuality } from './readingQuality'

export const readingApi = {
  forMission: async (params: {
    missionId: string; executionId?: string; nodeId?: string; sensorType?: string
    page: number; pageSize: number
  }, signal?: AbortSignal): Promise<ReadingPage> => {
    if (!params.missionId.trim()) throw new Error('Mission is required')
    const { data } = await axiosClient.get<ReadingPage>('/v1/readings', {
      params: { ...params, sortBy: 'measuredAt', sortDirection: 'desc' }, signal,
    })
    if (!data || !Array.isArray(data.items) || data.page !== params.page ||
      data.pageSize !== params.pageSize || !Number.isSafeInteger(data.total) || data.total < 0 ||
      data.items.some(row => !row || row.missionId !== params.missionId ||
        (params.executionId && row.executionId !== params.executionId) ||
        (params.nodeId && row.nodeId !== params.nodeId) ||
        (params.sensorType && row.sensorType !== params.sensorType))) {
      throw new Error('Invalid mission reading scope or pagination')
    }
    return { ...data, items: await assessReadingQuality(data.items, signal) }
  },
  list: async (params: ReadingFilter & { page?: number; pageSize?: number; sortBy?: 'collectedAt'; sortDirection?: 'desc' }, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ReadingPage>('/v1/readings', { params, signal })
    if (!Array.isArray(data.items)) throw new Error('Danh sách dữ liệu cảm biến không hợp lệ')
    return { ...data, items: await assessReadingQuality(data.items, signal) }
  },
  timeSeries: async (params: ReadingFilter & { from: string; to: string; interval: 'HOUR' | 'DAY' }, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<TimePoint[]>('/v1/readings/time-series', { params, signal })
    if (!Array.isArray(data)) throw new Error('Biểu đồ cảm biến không hợp lệ')
    return data
  },
}
