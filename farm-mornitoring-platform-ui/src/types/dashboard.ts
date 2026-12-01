export type StatusCount = { total: number; byStatus: Record<string, number> }

export type FarmSummary = {
  farmId: string | null
  farms: StatusCount
  zones: StatusCount
  sensorNodes: StatusCount
  uavs: StatusCount
  gateways: StatusCount
}

export type MissionSummary = {
  total: number
  draft: number
  planned: number
  running: number
  completed: number
  partial: number
  failed: number
  cancelled: number
}
