import { alertMissionId, sensorAlertDetails, readableAlertMessage, notificationAlertTitle } from '../utils/alertPresentation'

export function AlertContent({ message = '', missionId, missionName }: { message?: string; missionId?: string; missionName?: string }) {
  const sensor = sensorAlertDetails(message)
  const id = alertMissionId(message, missionId)
  return <>
    {sensor ? <span>Cảm biến <strong className="font-semibold text-gray-900">{sensor.code}</strong> có giá trị: <strong className="font-semibold text-gray-900">{sensor.value}{sensor.unit ? ` ${sensor.unit}` : ''}</strong> đã vượt ngưỡng cho phép.</span>
      : <span>{readableAlertMessage(message)}</span>}
    {id && <span className="mt-1 block">Nhiệm vụ: <strong className="font-medium text-gray-900">{missionName || 'Đang tải tên nhiệm vụ…'}</strong></span>}
  </>
}

export function NotificationAlertTitle({ title }: { title: string }) {
  const alert = notificationAlertTitle(title)
  if (!alert) return <span className="font-medium">{title}</span>
  const colors: Record<string, string> = { LOW: 'border-stone-300 bg-stone-100 text-stone-700',
    MEDIUM: 'border-amber-300 bg-amber-50 text-amber-800', HIGH: 'border-orange-300 bg-orange-50 text-orange-800',
    CRITICAL: 'border-red-300 bg-red-50 text-red-800' }
  return <><span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${colors[alert.severity]}`}>{alert.severity}</span><span className="font-medium">{alert.title}</span></>
}
