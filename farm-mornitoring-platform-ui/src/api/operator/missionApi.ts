import axiosClient from '../axiosClient'
import { parseInstant, toUtcISOString } from '../../helpers'
import { farmApi } from '../farm-device/farmApi'
import { gatewayApi } from '../farm-device/gatewayApi'
import { uavApi } from '../farm-device/uavApi'

import type {
  Mission,
  MissionStatus,
  MissionResult,
  Waypoint,
} from '../../types'

import type {
  MissionApiResponse,
  MissionDto,
  MissionDetailDto,
  MissionWaypointDto,
  MissionPageDto,
  MissionNodeResultDto,
  MissionStatusLogDto,
  MissionProgressDto,
  MissionProgressResponseDto,
  MissionRecoveryClaimResponseDto,
  MissionExecutionProgressResponseDto,
  MissionHeartbeatResponseDto,
  CreateMissionRequest,
  UpdateMissionRequest,
  MissionProgressRequest,
  MissionRecoveryClaimRequest,
  MissionRecoveryRenewRequest,
  MissionHeartbeatRequest,
  MissionResultRequest,
} from '../../types/mission'
import type { MissionSummary } from '../../types/dashboard'

// Chuyển Waypoint từ backend sang cấu trúc frontend
const toFrontendWaypoints = (
  waypoints?: MissionWaypointDto[]
): Waypoint[] | undefined => {
  return waypoints?.map((wp) => ({
    latitude: wp.lat,
    longitude: wp.lng,
    order: wp.seq,
    sensorNodeId: wp.nodeIds?.[0],
    nodeIds: wp.nodeIds || [],
  }))
}

const toMissionStatus = (status: string): MissionStatus => {
  switch (status) {
    case 'DRAFT':
      return 'draft'
    case 'IN_PROGRESS':
      return 'inProgress'
    case 'RUNNING':
      return 'running'
    case 'PLANNED':
      return 'planned'
    case 'PAUSED':
      return 'paused'
    case 'COMPLETED':
      return 'completed'
    case 'PARTIAL':
      return 'partial'
    case 'FAILED':
      return 'failed'
    case 'CANCELLED':
      return 'cancelled'
    default:
      return 'draft'
  }
}

const toMission = (m: MissionDto | MissionDetailDto): Mission => ({
  id: m.missionId,
  name: m.name,
  farmId: m.farmId,
  uavId: m.uavId,
  gatewayId: m.gatewayId,
  executionId: 'executionId' in m ? m.executionId : undefined,
  status: toMissionStatus(m.status),
  scheduledAt: m.plannedAt ?? undefined,
  startedAt: 'startedAt' in m ? m.startedAt : undefined,
  endedAt: 'endedAt' in m ? m.endedAt : undefined,
  totalNodes: m.totalNodes,
  successNodes: m.successNodes,
  failedNodes: m.failedNodes,
  notes: 'notes' in m ? m.notes : undefined,
  waypoints: toFrontendWaypoints(m.waypoints),
  sensorNodeIds: m.nodeIds,
})

export const missionApi = {
  summary: async (farmId?: string, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<MissionApiResponse<MissionSummary>>('/v1/missions/summary', {
      params: { farmId }, signal,
    })
    if (!data.result) throw new Error('Không có thống kê nhiệm vụ')
    return data.result
  },
  recent: async ({ farmId, size }: { farmId?: string; size: 5 | 8 }, signal?: AbortSignal): Promise<Mission[]> => {
    const { data } = await axiosClient.get<MissionApiResponse<MissionPageDto>>('/v1/missions', {
      params: { page: 0, size, direction: 'DESC', farmId }, signal,
    })
    if (!Array.isArray(data.result?.content)) throw new Error('Danh sách nhiệm vụ không hợp lệ')
    return data.result.content.map(toMission)
  },
  list: async (signal?: AbortSignal, includeNames = true) => {
    const firstPage = await axiosClient.get<MissionApiResponse<MissionPageDto>>('/v1/missions', {
      params: { page: 0, size: 100 },
      signal,
    })
    const page = firstPage.data.result
    const missions = [...page.content]
    for (let pageNumber = 1; pageNumber < page.totalPages; pageNumber++) {
      const response = await axiosClient.get<MissionApiResponse<MissionPageDto>>('/v1/missions', {
        params: { page: pageNumber, size: 100 },
        signal,
      })
      missions.push(...response.data.result.content)
    }

    if (!includeNames) return missions.map(toMission)

    const [farmsResult, uavsResult, gatewaysResult] = await Promise.allSettled([
      farmApi.list(signal),
      uavApi.list(undefined, undefined, signal),
      gatewayApi.list(undefined, undefined, signal),
    ])
    const farms = farmsResult.status === 'fulfilled' ? farmsResult.value : []
    const uavs = uavsResult.status === 'fulfilled' ? uavsResult.value : []
    const gateways = gatewaysResult.status === 'fulfilled' ? gatewaysResult.value : []
    const farmNames = new Map(farms.map(item => [item.id, item.name]))
    const uavNames = new Map(uavs.map(item => [item.id, item.name || item.code]))
    const gatewayNames = new Map(gateways.map(item => [item.id, item.name || item.code]))

    return missions.map(item => ({
      ...toMission(item),
      farmName: farmNames.get(item.farmId),
      uavName: uavNames.get(item.uavId),
      gatewayName: gatewayNames.get(item.gatewayId),
    }))
  },

  start: async (id: string) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionDto>
    >(`/v1/missions/${id}/start`)

    const result = response.data.result

    if (!result) {
      throw new Error('Không thể bắt đầu Mission')
    }

    return toMission(result)
  },

  cancel: async (id: string) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionDto>
    >(`/v1/missions/${id}/cancel`)

    const result = response.data.result

    if (!result) {
      throw new Error('Không thể hủy Mission')
    }

    return toMission(result)
  },

  get: async (id: string, signal?: AbortSignal) => {
    const response = await axiosClient.get<
      MissionApiResponse<MissionDetailDto>
    >(`/v1/missions/${id}`, { signal })

    if (!response.data.result) {
      throw new Error('Không tìm thấy thông tin Mission')
    }

    return toMission(response.data.result)
  },

  create: async (
    body: Omit<Partial<Mission>, 'waypoints'> & {
      waypoints?: {
        latitude: number
        longitude: number
        nodeIds: string[]
      }[]
    }
  ) => {
    const requestBody: CreateMissionRequest = {
      farmId: body.farmId!,
      uavId: body.uavId!,
      gatewayId: body.gatewayId!,
      name: body.name!,
      plannedAt: body.scheduledAt
        ? toUtcISOString(body.scheduledAt)
        : undefined,
      nodeIds: body.sensorNodeIds || [],
      waypoints: (body.waypoints || []).map((wp, index) => ({
        seq: index + 1,
        lat: wp.latitude,
        lng: wp.longitude,
        nodeIds: wp.nodeIds,
      })),
    }

    const response = await axiosClient.post<
      MissionApiResponse<MissionDto>
    >('/v1/missions/createMission', requestBody)

    const result = response.data.result

    if (!result) {
      throw new Error('Không tạo được Mission')
    }

    return toMission(result)
  },

  update: async (id: string, body: Partial<Mission>) => {
    if (!body.name?.trim()) {
      throw new Error('Tên Mission không được để trống')
    }

    if (!body.scheduledAt) {
      throw new Error('Vui lòng chọn thời gian thực hiện')
    }

    const requestBody: UpdateMissionRequest = {
      name: body.name.trim(),
      notes: body.notes,
      plannedAt: toUtcISOString(body.scheduledAt),
    }

    const response = await axiosClient.put<
      MissionApiResponse<MissionDto>
    >(`/v1/missions/${id}`, requestBody)

    const result = response.data.result

    if (!result) {
      throw new Error('Không cập nhật được Mission')
    }

    return {
      id: result.missionId,
      name: result.name,
      farmId: result.farmId,
      uavId: result.uavId,
      gatewayId: result.gatewayId,
      status: toMissionStatus(result.status),
      scheduledAt: result.plannedAt ?? undefined,
      waypoints: toFrontendWaypoints(result.waypoints),
      sensorNodeIds: result.nodeIds,
    }
  },

  results: async (id: string, signal?: AbortSignal): Promise<MissionResult[]> => {
    const response = await axiosClient.get<
        MissionApiResponse<MissionNodeResultDto[]>
    >(`/v1/missions/${id}/results`, { signal })

    if (!Array.isArray(response.data.result)) throw new Error('Invalid mission results response')
    return response.data.result.map((item) => ({
        id: item.nodeId,
        missionId: id,
        sensorNodeId: item.nodeId,
        result: item.result === 'PENDING' || item.result === 'SUCCESS' || item.result === 'FAILED'
          ? item.result
          : 'UNKNOWN',
        message: item.errorMessage ?? undefined,
      errorCode: item.errorCode ?? undefined,
      recordsCount: item.recordsCount ?? undefined,
        collectedAt: item.collectedAt ?? undefined,
    }))
    },

  statusLogs: async (id: string, signal?: AbortSignal) => {
    const response = await axiosClient.get<
      MissionApiResponse<MissionStatusLogDto[]>
    >(`/v1/missions/${id}/status-logs`, { signal })

    if (!Array.isArray(response.data.result)) throw new Error('Invalid mission history response')
    return [...new Map(response.data.result.map(log => [log.logId, log])).values()]
      .sort((a, b) => parseInstant(a.createdAt) - parseInstant(b.createdAt))
  },

  progress: async (id: string, signal?: AbortSignal) => {
    const response = await axiosClient.get<
      MissionApiResponse<MissionProgressDto>
    >(`/v1/missions/${id}/progress`, { signal })

    const result = response.data.result

    if (!result) {
      throw new Error('Không lấy được tiến độ Mission')
    }

    return result
  },

  updateProgress: async (
    id: string,
    body: MissionProgressRequest
  ) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionProgressResponseDto>
    >(`/v1/missions/${id}/progress`, body)

    const result = response.data.result

    if (!result) {
      throw new Error('Không thể cập nhật tiến độ Mission')
    }

    return result
  },

  recoverable: async () => {
    const response = await axiosClient.get<
      MissionApiResponse<unknown>
    >('/v1/missions/recoverable')

    return response.data.result
  },

  recoveryClaim: async (
    missionId: string,
    data: MissionRecoveryClaimRequest
  ) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionRecoveryClaimResponseDto>
    >(
      `/v1/missions/${missionId}/recovery-claim`,
      data
    )

    return response.data.result
  },

  recoveryRenew: async (
    missionId: string,
    data: MissionRecoveryRenewRequest
  ) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionRecoveryClaimResponseDto>
    >(
      `/v1/missions/${missionId}/recovery-renew`,
      data
    )

    return response.data.result
  },

  plan: async (missionId: string) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionDto>
    >(`/v1/missions/${missionId}/plan`)

    if (!response.data.result) throw new Error('Không thể lập kế hoạch Mission')
    return toMission(response.data.result)
  },

  executionProgress: async (
    missionId: string,
    executionId: string
  ) => {
    const response = await axiosClient.get<
      MissionApiResponse<MissionExecutionProgressResponseDto>
    >(
      `/v1/missions/${missionId}/executions/${executionId}/progress`
    )

    return response.data.result
  },

  heartbeat: async (
    missionId: string,
    data: MissionHeartbeatRequest
  ) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionHeartbeatResponseDto>
    >(
      `/v1/missions/${missionId}/heartbeat`,
      data
    )

    return response.data.result
  },

  submitResults: async (
    missionId: string,
    data: MissionResultRequest
  ) => {
    const response = await axiosClient.post<
      MissionApiResponse<MissionDto>
    >(
      `/v1/missions/${missionId}/results`,
      data
    )

    return response.data.result
  },
}
