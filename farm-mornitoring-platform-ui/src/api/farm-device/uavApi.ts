import axiosClient from '../axiosClient'
import type {
  Uav,
  UavDto,
  UavStatus,
} from '../../types/uav'
import { listAll } from '../pagination'

const toUav = (u: UavDto): Uav => ({
  id: u.uavId,
  farmId: u.farmId,
  code: u.serialNo,
  name: u.name,
  model: u.model,
  maxFlightMin: u.maxFlightMin,
  homeLat: u.homeLat,
  homeLng: u.homeLng,
  status: u.status.toLowerCase() as UavStatus,
})

export const uavApi = {
  list: async (farmId?: string, status?: UavStatus, signal?: AbortSignal): Promise<Uav[]> =>
    (await listAll<UavDto>('/v1/uavs', {
      farmId: farmId || undefined,
      status: status?.toUpperCase(),
    }, signal)).map(toUav),

  get: async (id: string, signal?: AbortSignal): Promise<Uav> => {
    const { data } = await axiosClient.get<UavDto>(
      `/v1/uavs/${id}`, { signal }
    )

    return toUav(data)
  },

  create: async (body: Partial<Uav>): Promise<Uav> => {
    const { data } = await axiosClient.post<UavDto>(
      '/v1/uavs',
      {
        farmId: body.farmId,
        serialNo: body.code,
        name: body.name,
        model: body.model,
        maxFlightMin: body.maxFlightMin,
        homeLat: body.homeLat,
        homeLng: body.homeLng,
      }
    )

    return toUav(data)
  },

  update: async (
    id: string,
    body: Partial<Uav>
  ): Promise<Uav> => {
    const { data } = await axiosClient.patch<UavDto>(
      `/v1/uavs/${id}`,
      {
        name: body.name,
        model: body.model,
        maxFlightMin: body.maxFlightMin,
        homeLat: body.homeLat,
        homeLng: body.homeLng,
        status: body.status?.toUpperCase(),
      }
    )

    return toUav(data)
  },
}
