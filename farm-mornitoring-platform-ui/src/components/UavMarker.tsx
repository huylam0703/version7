import { useEffect, useRef, useState } from 'react'
import { Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import type { ReactNode } from 'react'
import { parseInstant } from '../helpers'

type UavMarkerProps = {
  position: [number, number]
  heading?: number
  label?: string
  status?: string
  timestamp?: string
  popup?: ReactNode
}

function droneIcon(label: string, heading: number, flying: boolean, collecting: boolean) {
  const escapedLabel = label.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)
  return L.divIcon({
    className: 'uav-marker-host',
    html: `<div class="uav-marker">
      <div class="uav-drone ${flying ? 'uav-drone--flying' : ''} ${collecting ? 'uav-drone--collecting' : ''}" style="transform:rotate(${heading}deg)">
        <svg viewBox="0 0 64 64" width="48" height="48" role="img" aria-label="UAV">
          <g class="uav-rotors" fill="none" stroke="#172033" stroke-width="3">
            <circle cx="14" cy="14" r="8"/><circle cx="50" cy="14" r="8"/><circle cx="14" cy="50" r="8"/><circle cx="50" cy="50" r="8"/>
            <path d="M20 20 28 28M44 20 36 28M20 44 28 36M44 44 36 36"/>
          </g>
          <path d="M25 24h14l5 16-12 9-12-9z" fill="#2563eb" stroke="#fff" stroke-width="2"/>
          <path d="M32 27v19" stroke="#bfdbfe" stroke-width="2"/>
          <path d="M27 32h10" stroke="#bfdbfe" stroke-width="2"/>
          <path d="M32 17v8" stroke="#172033" stroke-width="3"/>
          <circle cx="32" cy="14" r="3" fill="#f97316" stroke="#fff" stroke-width="1.5"/>
        </svg>
      </div>
      ${label ? `<span class="uav-marker__label">${escapedLabel}</span>` : ''}
    </div>`,
    iconSize: [92, 76],
    iconAnchor: [46, 38],
  })
}

export function UavMarker({ position, heading = 0, label = 'UAV', status, timestamp, popup }: UavMarkerProps) {
  const [displayPosition, setDisplayPosition] = useState(position)
  const displayRef = useRef(position)
  const lastTimestampRef = useRef<string | undefined>(undefined)

  useEffect(() => {
    const from = displayRef.current
    const backendDelta = timestamp && lastTimestampRef.current
      ? parseInstant(timestamp) - parseInstant(lastTimestampRef.current)
      : 0
    lastTimestampRef.current = timestamp

    if (!Number.isFinite(backendDelta) || backendDelta <= 0) {
      displayRef.current = position
      setDisplayPosition(position)
      return
    }

    const duration = Math.min(2000, Math.max(250, backendDelta))
    const startedAt = performance.now()
    let frame = 0
    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const next: [number, number] = [
        from[0] + (position[0] - from[0]) * progress,
        from[1] + (position[1] - from[1]) * progress,
      ]
      displayRef.current = next
      setDisplayPosition(next)
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [position[0], position[1], timestamp])

  const normalizedStatus = status?.toUpperCase()
  const icon = droneIcon(
    label,
    heading,
    normalizedStatus === 'FLYING' || normalizedStatus === 'RECOVERING',
    normalizedStatus === 'COLLECTING',
  )

  return (
    <Marker position={displayPosition} icon={icon} zIndexOffset={1000}>
      {popup ? <Popup>{popup}</Popup> : <Popup>{label} · {status || 'Chưa có trạng thái'}</Popup>}
    </Marker>
  )
}
