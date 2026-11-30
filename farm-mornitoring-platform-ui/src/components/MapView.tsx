import {
    LayersControl,
    MapContainer,
    Marker,
    Polygon,
    Polyline,
    Popup,
    TileLayer,
    ZoomControl,
    useMap,
} from 'react-leaflet'
import L from 'leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { useEffect, type ReactNode } from 'react'
import { satelliteTiles } from '../utils/mapTiles'
import { UavMarker } from './UavMarker'

const defaultIcon = L.icon({
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
})

L.Marker.prototype.options.icon = defaultIcon

type Point = {
    id: string
    lat: number
    lng: number
    popup?: ReactNode
    kind?: 'uav' | 'default'
    heading?: number
    label?: string
    status?: string
    timestamp?: string
}

function FitPoints({ points, path }: { points: Point[]; path: [number, number][] }) {
    const map = useMap()
    const staticPoints = points.filter((point) => point.kind !== 'uav')
    const signature = [
        ...staticPoints.map((point) => `${point.id}:${point.lat}:${point.lng}`),
        ...path.map((point) => point.join(':')),
    ].join(',')

    useEffect(() => {
        if (staticPoints.length === 0 && path.length === 0) return

        const bounds = L.latLngBounds([
            ...staticPoints.map((point) => [point.lat, point.lng] as [number, number]),
            ...path,
        ])
        map.fitBounds(bounds.pad(0.25))

        // Fit only when the actual coordinates change.
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [map, signature])

    return null
}

export function MapView({
                            center = [10.76, 106.66],
                            zoom = 12,
                            points = [],
                            polygons = [],
                            path = [],
                            completedPath = [],
                            remainingPath = [],
                            height = 420,
                            satellite = false,
                        }: {
    center?: [number, number]
    zoom?: number
    points?: Point[]
    polygons?: [number, number][][]
    path?: [number, number][]
    completedPath?: [number, number][]
    remainingPath?: [number, number][]
    height?: number
    satellite?: boolean
}) {
    return (
        <div style={{ height }} className="overflow-hidden rounded-2xl border border-line">
            <MapContainer center={center} zoom={zoom} scrollWheelZoom zoomControl={false}>
                <ZoomControl zoomInTitle="Phóng to" zoomOutTitle="Thu nhỏ" />

                <LayersControl position="topright">
                    <LayersControl.BaseLayer name="Ảnh vệ tinh" checked={satellite}>
                        <TileLayer {...satelliteTiles} />
                    </LayersControl.BaseLayer>

                    <LayersControl.BaseLayer name="Bản đồ đường phố" checked={!satellite}>
                        <TileLayer
                            attribution='&copy; Những người đóng góp cho <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                            maxNativeZoom={19}
                            maxZoom={22}
                        />
                    </LayersControl.BaseLayer>
                </LayersControl>

                <FitPoints points={points} path={path} />

                {polygons.map((polygon, index) => (
                    <Polygon
                        key={index}
                        positions={polygon}
                        pathOptions={{ color: '#c45c26', fillColor: '#c45c26', fillOpacity: 0.15 }}
                    />
                ))}

                {path.length > 1 && completedPath.length === 0 && remainingPath.length === 0 && (
                    <Polyline
                        positions={path}
                        pathOptions={{ color: '#c45c26', weight: 4, dashArray: '8 8' }}
                    />
                )}

                {completedPath.length > 1 && (
                    <Polyline
                        positions={completedPath}
                        pathOptions={{ color: '#16a34a', weight: 5 }}
                    />
                )}

                {remainingPath.length > 1 && (
                    <Polyline
                        positions={remainingPath}
                        pathOptions={{ color: '#2563eb', weight: 4, dashArray: '8 8' }}
                    />
                )}

                {points.map((point) =>
                    point.kind === 'uav' ? (
                        <UavMarker
                            key={point.id}
                            position={[point.lat, point.lng]}
                            heading={point.heading}
                            label={point.label}
                            status={point.status}
                            timestamp={point.timestamp}
                            popup={point.popup}
                        />
                    ) : (
                        <Marker key={point.id} position={[point.lat, point.lng]} icon={defaultIcon}>
                            {point.popup ? <Popup>{point.popup}</Popup> : null}
                        </Marker>
                    ),
                )}
            </MapContainer>
        </div>
    )
}