import axiosClient from '../axiosClient'
import type { FlightTelemetry } from '../../types/telemetry'

export const telemetryApi = {
  get: async (missionId: string): Promise<FlightTelemetry> => {
    const { data } = await axiosClient.get<FlightTelemetry>(
      `/v1/uav/missions/${missionId}/telemetry`,
    )
    return data
  },
}
