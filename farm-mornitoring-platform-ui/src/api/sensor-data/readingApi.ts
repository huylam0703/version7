import axiosClient from '../axiosClient'
import type { ReadingFilter, ReadingPage, TimePoint } from '../../types/reading'

export const readingApi = {
  list: async (params: ReadingFilter & { page?: number; pageSize?: number; sortBy?: 'collectedAt'; sortDirection?: 'desc' }, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ReadingPage>('/v1/readings', { params, signal })
    if (!Array.isArray(data.items)) throw new Error('Danh sách dữ liệu cảm biến không hợp lệ')
    return data
  },
  timeSeries: async (params: ReadingFilter & { from: string; to: string; interval: 'HOUR' | 'DAY' }, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<TimePoint[]>('/v1/readings/time-series', { params, signal })
    if (!Array.isArray(data)) throw new Error('Biểu đồ cảm biến không hợp lệ')
    return data
  },
}
