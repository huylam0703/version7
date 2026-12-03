export type FlightStatus =
  | 'READY'
  | 'FLYING'
  | 'COLLECTING'
  | 'RECOVERING'
  | 'DISCONNECTED'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED'

export type FlightTelemetry = {
  missionId: string
  executionId: string
  latitude: number
  longitude: number
  altitudeM: number
  speedMps: number
  headingDeg: number
  batteryPercent: number
  currentWaypointSeq: number | null
  targetWaypointSeq: number | null
  flightStatus: FlightStatus
  timestamp: string
}
