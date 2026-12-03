export type ReadingFilter = {
  missionId?: string
  executionId?: string
  nodeId?: string
  zoneId?: string
  farmId?: string
  sensorType?: string
  from?: string
  to?: string
  validationStatus?: 'VALID' | 'INVALID'
  valueKind?: 'PHYSICAL' | 'CONVERTED' | 'ADC_RAW'
}

export type ReadingView = {
  id: number
  nodeId: string
  sensorType: string
  sensorValue: number
  unit: string | null
  valueKind: 'PHYSICAL' | 'CONVERTED' | 'ADC_RAW' | null
  adcResolutionBits: number | null
  measuredAt: string
  collectedAt: string | null
  receivedAt: string
  latitude: number
  longitude: number
  validationStatus: string
  farmId: string | null
  zoneId: string | null
  missionId: string | null
  executionId: string | null
}

export type ReadingPage = { items: ReadingView[]; page: number; pageSize: number; total: number }

export type TimePoint = {
  bucketStart: string
  sensorType: string
  unit: string | null
  valueKind: 'PHYSICAL' | 'CONVERTED' | 'ADC_RAW'
  adcResolutionBits: number | null
  min: number
  max: number
  avg: number
  count: number
}
