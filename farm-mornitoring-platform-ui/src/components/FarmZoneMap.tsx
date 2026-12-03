import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import 'leaflet-draw'
import 'leaflet-draw/dist/leaflet.draw.css'
import { LayersControl, MapContainer, Marker, Polygon, Polyline, Popup, Tooltip, TileLayer, ZoomControl, useMap, useMapEvents } from 'react-leaflet'
import { satelliteTiles } from '../utils/mapTiles'
import type { Polygon as GeoPolygon } from 'geojson'
import { defaultFarmMapCenter, leafletRings, readBoundary, type Coordinates } from '../utils/farmZoneGeometry'
import { Button } from './Ui'

const { draw, edit } = L.drawLocal
draw.toolbar.buttons.polygon = 'Vẽ ranh giới'
draw.toolbar.actions = { title: 'Hủy vẽ', text: 'Hủy' }
draw.toolbar.finish = { title: 'Hoàn tất vẽ', text: 'Hoàn tất' }
draw.toolbar.undo = { title: 'Xóa điểm vừa vẽ', text: 'Xóa điểm cuối' }
draw.handlers.polygon.tooltip = {
  start: 'Nhấp để bắt đầu vẽ ranh giới.',
  cont: 'Nhấp để vẽ điểm tiếp theo.',
  end: 'Nhấp vào điểm đầu tiên để khép kín ranh giới.',
}
draw.handlers.polyline.error = '<strong>Lỗi:</strong> Các cạnh ranh giới không được giao nhau!'
edit.toolbar.buttons = {
  edit: 'Chỉnh sửa ranh giới',
  editDisabled: 'Chưa có ranh giới để chỉnh sửa',
  remove: 'Xóa ranh giới',
  removeDisabled: 'Chưa có ranh giới để xóa',
}
edit.toolbar.actions = {
  save: { title: 'Lưu thay đổi', text: 'Lưu' },
  cancel: { title: 'Hủy thay đổi', text: 'Hủy' },
  clearAll: { title: 'Xóa tất cả ranh giới', text: 'Xóa tất cả' },
}
edit.handlers.edit.tooltip = {
  text: 'Kéo các điểm để chỉnh sửa ranh giới.',
  subtext: 'Nhấp Hủy để bỏ các thay đổi.',
}
edit.handlers.remove.tooltip = { text: 'Nhấp vào ranh giới để xóa.' }

const pin = L.icon({ iconUrl: markerIcon, shadowUrl: markerShadow, iconSize: [25, 41], iconAnchor: [12, 41] })
const nodeLocationPin = L.divIcon({
  className: '',
  html: '<span style="display:block;width:20px;height:20px;border:3px solid white;border-radius:50%;background:#16a34a;box-shadow:0 1px 5px #0008"></span>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
})
const waypointPin = (order?: number, color = '#c45c26') => L.divIcon({
  className: '',
  html: `<span style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border:3px solid white;border-radius:50%;background:${color};color:white;font-size:12px;font-weight:700;box-shadow:0 1px 5px #0008">${order ?? ''}</span>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
})
const farmStyle = { color: '#f59e0b', fillOpacity: 0.08, weight: 3 }
const zoneStyle = { color: '#38bdf8', fillOpacity: 0.16, weight: 2 }
const draftStyle = { color: '#34d399', fillOpacity: 0.25, weight: 3 }

type NamedBoundary = { id: string; name: string; polygon: GeoPolygon; popup?: ReactNode }
type MapPoint = { id: string; lat: number; lng: number; popup?: ReactNode; label?: string; kind?: 'node' | 'free' | 'home' | 'return'; draggable?: boolean }

function MapClickPicker({ enabled, onPick }: { enabled?: boolean; onPick?: (point: Coordinates) => void }) {
  useMapEvents({
    click: ({ latlng }) => {
      if (enabled) onPick?.([latlng.lat, L.Util.wrapNum(latlng.lng, [-180, 180], true)])
    },
  })
  return null
}
type BoundaryEditor = {
  value?: string | null
  onChange: (value: string | null) => void
  onBusyChange: (busy: boolean) => void
}

function BaseLayers({ onSatelliteError }: { onSatelliteError: (failed: boolean) => void }) {
  const map = useMap()
  const streetLayer = useRef<L.TileLayer>(null)
  return (
    <LayersControl position="topright">
      <LayersControl.BaseLayer name="Ảnh vệ tinh" checked>
        <TileLayer
          {...satelliteTiles}
          eventHandlers={{
            load: ({ target }) => { if (map.hasLayer(target)) onSatelliteError(false) },
            tileerror: ({ target }) => {
              if (!map.hasLayer(target) || !streetLayer.current) return
              map.removeLayer(target)
              streetLayer.current.addTo(map)
              onSatelliteError(true)
            },
          }}
        />
      </LayersControl.BaseLayer>
      <LayersControl.BaseLayer name="Bản đồ đường phố">
        <TileLayer
          ref={streetLayer}
          attribution='&copy; Những người đóng góp cho <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxNativeZoom={19}
          maxZoom={22}
        />
      </LayersControl.BaseLayer>
    </LayersControl>
  )
}

function Viewport({
  fit, destination, invalidate,
}: { fit?: string; destination?: { point: Coordinates }; invalidate?: boolean }) {
  const map = useMap()
  const destinationKey = destination?.point.join(',')

  useEffect(() => {
    if (!fit) return
    const points: Coordinates[] = JSON.parse(fit)
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 18, animate: false })
  }, [map, fit])

  useEffect(() => {
    if (!destinationKey) return
    const [lat, lng] = destinationKey.split(',').map(Number)
    map.flyTo([lat, lng], Math.max(map.getZoom(), 17))
  }, [map, destinationKey])

  useEffect(() => {
    if (invalidate) window.setTimeout(() => map.invalidateSize(), 0)
  }, [invalidate, map])

  return null
}

function DrawingTools({ editor, onPoint, onDrawing }: {
  editor?: BoundaryEditor
  onPoint?: (point: Coordinates) => void
  onDrawing: (busy: boolean) => void
}) {
  const map = useMap()
  const group = useRef<L.FeatureGroup>(null)
  const busy = useRef(false)
  const onChange = editor?.onChange
  const onBusyChange = editor?.onBusyChange
  const value = editor?.value

  useMapEvents({
    click: ({ latlng }) => {
      if (!busy.current) onPoint?.([latlng.lat, L.Util.wrapNum(latlng.lng, [-180, 180], true)])
    },
  })

  useEffect(() => {
    if (!onChange) return
    const layers = L.featureGroup().addTo(map)
    group.current = layers
    const editOptions = { featureGroup: layers, poly: { allowIntersection: false } }
    const control = new L.Control.Draw({
      position: 'topleft',
      draw: {
        polygon: { allowIntersection: false, shapeOptions: draftStyle },
        polyline: false, rectangle: false, circle: false, marker: false, circlemarker: false,
      },
      edit: editOptions,
    })
    const saveBoundary = (layer: L.Polygon) => onChange(JSON.stringify(layer.toGeoJSON(false).geometry))
    const created = (event: L.LeafletEvent) => saveBoundary((event as L.DrawEvents.Created).layer as L.Polygon)
    const edited = (event: L.LeafletEvent) => (event as L.DrawEvents.Edited).layers.eachLayer(layer => {
      if (layer instanceof L.Polygon) saveBoundary(layer)
    })
    const deleted = () => onChange(null)
    const setBusy = (active: boolean) => {
      busy.current = active
      onBusyChange?.(active)
      onDrawing(active)
    }
    const start = () => setBusy(true)
    const stop = () => setBusy(false)
    const starts = 'draw:drawstart draw:editstart draw:deletestart'
    const stops = 'draw:drawstop draw:editstop draw:deletestop'

    map.addControl(control)
    map.on('draw:created', created).on('draw:edited', edited).on('draw:deleted', deleted)
    map.on(starts, start).on(stops, stop)
    return () => {
      map.off('draw:created', created).off('draw:edited', edited).off('draw:deleted', deleted)
      map.off(starts, start).off(stops, stop)
      map.removeControl(control)
      map.removeLayer(layers)
      group.current = null
      setBusy(false)
    }
  }, [map, onChange, onBusyChange, onDrawing])

  useEffect(() => {
    const layers = group.current
    if (!layers) return
    layers.clearLayers()
    const polygon = readBoundary({ boundaryGeojson: value })
    if (polygon) L.polygon(leafletRings(polygon), draftStyle).addTo(layers)
  }, [map, value, onChange, onBusyChange, onDrawing])

  return null
}

function NodeLocationMarker({ point, onChange }: {
  point?: Coordinates
  onChange?: (point: Coordinates) => void
}) {
  if (!point || !onChange) return null
  return <Marker position={point} icon={nodeLocationPin} draggable eventHandlers={{ dragend: event => {
    const marker = event.target as L.Marker
    const location = marker.getLatLng()
    onChange([location.lat, L.Util.wrapNum(location.lng, [-180, 180], true)])
  } }} />
}

export function FarmZoneMap({
  center, fitBoundary, fitPoints, points = [], farm, zones = [], editor, onPickCenter, destination,
  selectedZoneId, nodeLocation, onNodeLocationChange, height = 420, onPointClick, onPointDrag,
  onPickWaypoint, mapClickEnabled, onMapClick, waypointOrder = {},
}: {
  center: Coordinates
  fitBoundary?: GeoPolygon
  fitPoints?: boolean
  points?: MapPoint[]
  farm?: NamedBoundary
  zones?: NamedBoundary[]
  editor?: BoundaryEditor
  onPickCenter?: (point: Coordinates) => void
  destination?: { point: Coordinates }
  selectedZoneId?: string
  nodeLocation?: Coordinates
  onNodeLocationChange?: (point: Coordinates) => void
  height?: number
  onPointClick?: (id: string) => void
  onPointDrag?: (id: string, point: Coordinates) => void
  onPickWaypoint?: (point: Coordinates) => void
  mapClickEnabled?: boolean
  onMapClick?: (point: Coordinates) => void
  waypointOrder?: Record<string, number>
}) {
  const [satelliteError, setSatelliteError] = useState(false)
  const [picking, setPicking] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const onDrawing = useCallback((active: boolean) => {
    setDrawing(active)
    if (active) setPicking(false)
  }, [])
  const pickLocation = onNodeLocationChange ?? onPickCenter
  const handleBoundaryClick = useCallback((event: L.LeafletMouseEvent) => {
    // Leaflet polygons consume the click before the map-level handlers can see it.
    // Forward the exact click coordinate to the active picker instead.
    L.DomEvent.stopPropagation(event.originalEvent)
    const point: Coordinates = [
      event.latlng.lat,
      L.Util.wrapNum(event.latlng.lng, [-180, 180], true),
    ]

    if (picking) {
      event.target.closePopup()
      pickLocation?.(point)
      setPicking(false)
      return
    }

    if (mapClickEnabled) {
      event.target.closePopup()
      onMapClick?.(point)
    }
  }, [mapClickEnabled, onMapClick, pickLocation, picking])
  const fit = fitBoundary ? leafletRings(fitBoundary)[0] : fitPoints ? [
    ...zones.flatMap(zone => leafletRings(zone.polygon)[0]),
    ...points.map(({ lat, lng }): Coordinates => [lat, lng]),
  ] : undefined

  return (
    <div className="space-y-2">
      {(editor || pickLocation) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
          {pickLocation && (
            <Button variant={picking && !drawing ? 'primary' : 'outline'} disabled={drawing}
              onClick={() => setPicking(!picking)}>
              {picking && !drawing ? 'Hủy chọn vị trí' : editor ? 'Chọn tâm trên bản đồ' : 'Chọn vị trí nút cảm biến'}
            </Button>
          )}
          <span>{picking && !drawing ? 'Nhấn vào một điểm trên bản đồ để chọn vị trí.' : editor ?
            'Dùng thanh công cụ bản đồ để vẽ, chỉnh sửa hoặc xóa ranh giới. Nhấn vào đỉnh đầu tiên để hoàn tất.' :
            'Nhấn vào bản đồ để đặt nút cảm biến, hoặc kéo điểm đánh dấu để điều chỉnh vị trí.'}</span>
        </div>
      )}
      <div className="relative isolate overflow-hidden rounded-2xl border border-line" style={{ height }}>
        <MapContainer center={center} zoom={center === defaultFarmMapCenter ? 12 : 16} maxZoom={22} zoomAnimation={false} zoomControl={false}>
          <ZoomControl zoomInTitle="Phóng to" zoomOutTitle="Thu nhỏ" />
          <BaseLayers onSatelliteError={setSatelliteError} />
          <MapClickPicker enabled={mapClickEnabled} onPick={onMapClick} />
          <Viewport fit={fit?.length ? JSON.stringify(fit) : undefined} destination={destination} invalidate={!!(editor || pickLocation)} />
          <DrawingTools editor={editor} onDrawing={onDrawing} onPoint={picking ? point => {
            pickLocation?.(point)
            setPicking(false)
          } : undefined} />
          {farm && <Polygon positions={leafletRings(farm.polygon)} pathOptions={farmStyle} interactive={!editor}
            eventHandlers={!editor && (picking || mapClickEnabled) ? { click: handleBoundaryClick } : undefined}>
            {!editor && !picking && !mapClickEnabled && <Popup>{farm.name}</Popup>}
          </Polygon>}
          {zones.map(zone => (
            <Polygon key={zone.id} positions={leafletRings(zone.polygon)} pathOptions={selectedZoneId === zone.id ? { ...zoneStyle, color: '#7c3aed', fillColor: '#8b5cf6', fillOpacity: 0.28, weight: 4 } : zoneStyle} interactive={!editor}
              eventHandlers={!editor && (picking || mapClickEnabled) ? { click: handleBoundaryClick } : undefined}>
              {!editor && !picking && !mapClickEnabled && <Popup>{zone.popup ?? zone.name}</Popup>}
            </Polygon>
          ))}
          {points.map(point => {
            const color = point.kind === 'home' ? '#7c3aed' : point.kind === 'return' ? '#dc2626' : point.kind === 'free' ? '#2563eb' : '#c45c26'
            return <Marker key={point.id} position={[point.lat, point.lng]}
              icon={waypointOrder[point.id] ? waypointPin(waypointOrder[point.id], color) : point.kind === 'node' ? nodeLocationPin : pin}
              interactive={!editor} draggable={point.draggable}
              eventHandlers={{
                ...(onPointClick && !editor ? { click: () => onPointClick(point.id) } : {}),
                ...(onPointDrag && point.draggable ? { dragend: event => {
                  const marker = event.target as L.Marker
                  const location = marker.getLatLng()
                  onPointDrag(point.id, [location.lat, L.Util.wrapNum(location.lng, [-180, 180], true)])
                } } : {}),
              }}>
              {point.popup && !editor && <Popup>{point.popup}</Popup>}
              {point.label && !editor && <Tooltip permanent direction="top" offset={[0, -12]}>{point.label}</Tooltip>}
            </Marker>
          })}
          {Object.keys(waypointOrder).filter(id => points.some(point => point.id === id)).length > 1 && (
            <Polyline positions={points.filter(point => waypointOrder[point.id] != null)
              .sort((a, b) => waypointOrder[a.id] - waypointOrder[b.id])
              .map(point => [point.lat, point.lng] as Coordinates)}
              pathOptions={{ color: '#c45c26', weight: 4, dashArray: '8 8' }} />
          )}
          <NodeLocationMarker point={nodeLocation} onChange={onNodeLocationChange} />
        </MapContainer>
      </div>
      {(farm || zones.length > 0 || editor) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {farm && <span><span className="text-amber-600" aria-hidden="true">■ </span>Ranh giới trang trại</span>}
          {zones.length > 0 && <span><span className="text-sky-600" aria-hidden="true">■ </span>Phân khu hiện có</span>}
          {editor && <span><span className="text-emerald-600" aria-hidden="true">■ </span>Ranh giới đang chỉnh sửa</span>}
        </p>
      )}
      {satelliteError && <p role="status" className="text-sm text-amber-800">Không tải được ảnh vệ tinh. Bản đồ đường phố đang được hiển thị.</p>}
    </div>
  )
}
