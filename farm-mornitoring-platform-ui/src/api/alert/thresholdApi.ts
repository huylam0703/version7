import axiosClient from '../axiosClient'
import type { Threshold, ThresholdRequest } from '../../types/alert'

export const thresholdApi = {
  list: async (signal?: AbortSignal) => {
    const { data } = await axiosClient.get<Threshold[]>('/v1/thresholds', { signal })
    if (!Array.isArray(data)) throw new Error('Danh sách ngưỡng không hợp lệ')
    return data
  },
  save: async (body: ThresholdRequest) => {
    if (!Number.isFinite(body.minValue) || !Number.isFinite(body.maxValue) || body.minValue > body.maxValue) {
      throw new Error('Ngưỡng không hợp lệ')
    }
    const { data } = await axiosClient.put<Threshold>('/v1/thresholds', {
      farmId: body.farmId, sensorCode: body.sensorCode,
      minValue: body.minValue, maxValue: body.maxValue, severity: body.severity,
    })
    return data
  },
}
