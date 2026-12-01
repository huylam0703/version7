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
