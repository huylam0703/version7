export type AlertDto = {
  id: string
  nodeId: string | null
  missionId: string | null
  readingId: string | null
  alertType: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  message: string
  status: 'NEW' | 'ACKNOWLEDGED' | 'RESOLVED'
  createdAt: string | null
}

export type AlertSummary = {
  total: number
  byStatus: Record<AlertDto['status'], number>
  bySeverity: Record<AlertDto['severity'], number>
}

export type AlertListParams = {
  farmId?: string
  nodeId?: string
  missionId?: string
  status?: 'open' | 'acknowledged' | 'closed'
  severity?: 'low' | 'medium' | 'high' | 'critical'
  alertType?: string
}

export type Threshold = {
  id: string
  farmId: string | null
  sensorCode: 'AIR_TEMP' | 'AIR_HUMIDITY' | 'SOIL_MOISTURE' | 'LIGHT' | 'PH' | 'WATER_LEVEL' | 'SOIL_MOISTURE_ADC' | 'WATER_LEVEL_ADC'
  minValue: number
  maxValue: number
  severity: AlertDto['severity']
}

export type ThresholdRequest = Omit<Threshold, 'id'>
