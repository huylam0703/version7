import { useEffect, useState, type FormEvent } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { sensorNodeApi } from '../../api/farm-device/sensorNodeApi'
import { NODE_STATUS_LABELS, type SensorNodeDto } from '../../types/sensor'
import { getErrorMessage } from '../../api/errorHandler'
import type { Farm, Zone } from '../../types'
import { Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, Table, Textarea } from '../../components/Ui'
import { FarmZoneMap } from '../../components/FarmZoneMap'
import { areaInHectares, boundaryCenter, containsCenter, defaultFarmMapCenter, isCoordinate, isValidBoundary, namedBoundary, readBoundary, type Coordinates } from '../../utils/farmZoneGeometry'
import type { Polygon } from 'geojson'

const emptyForm: Partial<Farm> = {
  name: '',
  address: '',
  description: '',
  isActive: true,
}

export function FarmsPage() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [formError, setFormError] = useState('')

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<Partial<Farm>>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editLoading, setEditLoading] = useState(false)
  const [boundary, setBoundary] = useState<string | null>(null)
  const [initialBoundary, setInitialBoundary] = useState<Polygon>()
  const [initialCenter, setInitialCenter] = useState<Coordinates>(defaultFarmMapCenter)
  const [destination, setDestination] = useState<{ point: Coordinates }>()
  const [drawing, setDrawing] = useState(false)
  const [selected, setSelected] = useState<Farm | null>(null)
  const [zones, setZones] = useState<Zone[]>([])
  const [nodes, setNodes] = useState<SensorNodeDto[]>([])

  async function load() {
    try {
      setLoading(true)
      setError('')

      const data = await farmApi.list()
      setFarms(data)
    } catch (e) {
      setFarms([])
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const filtered = farms.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
  const pageSize = 8

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / pageSize)
  )

  const currentPage = Math.min(page, totalPages)

  const paged = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const draft = readBoundary({ boundaryGeojson: boundary })
  const validDraft = isValidBoundary(draft)
  const location: Coordinates | undefined = form.latitude != null && form.longitude != null &&
    isCoordinate(form.latitude, form.longitude) ? [form.latitude, form.longitude] : undefined
  const center = validDraft ? (location && containsCenter(draft, location) ? location : boundaryCenter(draft)) : undefined
  const marker = center ?? location
  const hectares = validDraft ? Number(areaInHectares(draft).toFixed(2)) : undefined

  function openForm(farm?: Farm) {
    const polygon = readBoundary(farm)
    setEditingId(farm?.id ?? null)
    setForm(farm ?? emptyForm)
    setFormError('')
    setBoundary(polygon ? JSON.stringify(polygon) : null)
    setInitialBoundary(polygon)
    setInitialCenter(farm?.latitude != null && farm.longitude != null && isCoordinate(farm.latitude, farm.longitude)
      ? [farm.latitude, farm.longitude]
      : defaultFarmMapCenter)
    setDestination(undefined)
    setDrawing(false)
    setOpen(true)
  }

  async function openEdit(id: string) {
    setError('')
    setEditLoading(true)
    try {
      openForm(await farmApi.get(id))
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setEditLoading(false)
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()

    if (saving || drawing || !validDraft || !center || !hectares) return
    if (!form.name?.trim()) {
      setFormError('Vui lòng nhập tên trang trại.')
      return
    }

    try {
      setSaving(true)
      setFormError('')

      const payload = { ...form, name: form.name.trim(), boundaryGeojson: boundary, latitude: center[0], longitude: center[1], areaHa: hectares }
      const saved = editingId ? await farmApi.update(editingId, payload) : await farmApi.create(payload)

      setOpen(false)
      await load()
      await openDetail(saved)
    } catch (e) {
      setFormError(getErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  async function openDetail(farm: Farm) {
    try {
      setDetailLoading(true)
      setError('')

      const [detail, farmZones, nodePage] =
        await Promise.all([
          farmApi.get(farm.id),
          zoneApi.list(farm.id),
          sensorNodeApi.list({
            farmId: farm.id,
            pageSize: 100,
          }),
        ])

      setSelected(detail)
      setZones(farmZones)
      setNodes(nodePage.items)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setDetailLoading(false)
    }
  }

  async function changeStatus(farm: Farm) {
    try {
      setError('')

      await farmApi.setActive(
        farm.id,
        farm.isActive === false
      )

      await load()

      if (selected?.id === farm.id) {
        await openDetail(farm)
      }
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  const nodePoints = nodes.flatMap(node => {
    if (
      node.lat == null ||
      node.lng == null ||
      !Number.isFinite(node.lat) ||
      !Number.isFinite(node.lng) ||
      Math.abs(node.lat) > 90 ||
      Math.abs(node.lng) > 180
    ) {
      return []
    }

    return [{
      id: node.nodeId,
      lat: node.lat,
      lng: node.lng,
      popup: `${node.name} - ${NODE_STATUS_LABELS[node.status] ?? node.status}`,
    }]
  })

  const farmOutline = selected ? namedBoundary(selected) : undefined
  const zoneOutlines = zones.flatMap(zone => {
    const item = namedBoundary(zone)
    return item ? [item] : []
  })
  const detailCenter: Coordinates | undefined = selected?.latitude != null && selected.longitude != null &&
    isCoordinate(selected.latitude, selected.longitude) ? [selected.latitude, selected.longitude] : undefined

  return (
    <div>
      <PageHeader
        title="Quản lý trang trại"
        description="Vẽ ranh giới trang trại và xem các phân khu canh tác trên bản đồ."
        actions={<Button onClick={() => openForm()} disabled={editLoading || saving}>Tạo trang trại</Button>}
      />
      <ErrorBox message={error} />
      <div className="mb-4 flex gap-2">
        <input
          className="w-full max-w-sm rounded-lg border px-3 py-2 text-sm"
          placeholder="Tìm trang trại..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
        />
      </div>
      <Card>
      {loading ? (
        <p className="py-4 text-center">
          Đang tải trang trại...
        </p>
      ) : error && farms.length === 0 ? (
        <div className="py-4 text-center">
          <Button variant="outline" onClick={() => load()}>
            Thử lại
          </Button>
        </div>
      ) : paged.length === 0 ? (
        <Empty text="Không tìm thấy trang trại." />
      ) : (
          <Table headers={['Tên', 'Địa chỉ', 'Diện tích (ha)', 'Tọa độ', 'Trạng thái', 'Thao tác']}>
            {paged.map((farm) => (
              <tr key={farm.id}>
                <td className="px-3 py-2 font-medium">{farm.name}</td>
                <td className="px-3 py-2">{farm.address || '—'}</td>
                <td className="px-3 py-2">{farm.areaHa ?? '—'}</td>
                <td className="px-3 py-2">{farm.latitude}, {farm.longitude}</td>
                <td className="px-3 py-2">{farm.isActive === false ? 'Ngừng hoạt động' : 'Đang hoạt động'}</td>
                <td className="px-3 py-2 space-x-2">
                  <button className="text-brand" onClick={() => openDetail(farm)}>Xem</button>
                  <button className="text-brand disabled:opacity-50" disabled={editLoading || saving} onClick={() => openEdit(farm.id)}>Chỉnh sửa</button>
                  <button
                    className="text-gray-600"
                    onClick={() => changeStatus(farm)}
                  >
                    {farm.isActive === false ? 'Kích hoạt' : 'Ngừng hoạt động'}
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <div className="mt-3 flex justify-end gap-2 text-sm">
          <Button
            variant="ghost"
            disabled={loading || currentPage <= 1}
            onClick={() => setPage(currentPage - 1)}
          >
            Trước
          </Button>

          <span className="py-2">
            Trang {currentPage} / {totalPages}
          </span>

          <Button
            variant="ghost"
            disabled={loading || currentPage >= totalPages}
            onClick={() => setPage(currentPage + 1)}
          >
            Tiếp
          </Button>
        </div>
      </Card>

      {detailLoading ? (
        <Card className="mt-4">
          <p className="py-4 text-center">
            Đang tải thông tin trang trại...
          </p>
        </Card>
      ) : selected ? (
        <Card className="mt-4">
          <h3 className="mb-2 font-medium">{selected.name}</h3>
          <p className="mb-3 text-sm text-muted">{[selected.address, selected.areaHa != null ? `${selected.areaHa} ha` : null].filter(Boolean).join(' · ')}</p>
          {!isValidBoundary(farmOutline?.polygon) && (
            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-amber-800">
              <span>Cần vẽ ranh giới trang trại trước khi tạo phân khu.</span>
              <Button variant="outline" disabled={editLoading || saving} onClick={() => openEdit(selected.id)}>Thêm ranh giới</Button>
            </div>
          )}
          <FarmZoneMap
            key={selected.id}
            center={detailCenter ?? defaultFarmMapCenter}
            fitBoundary={farmOutline?.polygon}
            fitPoints
            farm={farmOutline}
            zones={zoneOutlines}
            points={[
              ...(detailCenter ? [{ id: selected.id, lat: detailCenter[0], lng: detailCenter[1], popup: selected.name }] : []),
              ...nodePoints,
            ]}
          />
          <h4 className="mt-4 mb-2 text-sm font-medium">Phân khu trong trang trại</h4>
          {zones.length === 0 ? <Empty text="Chưa có phân khu" /> : zones.map((z) => <p key={z.id} className="text-sm">{z.name} — {z.cropType}</p>)}
        </Card>
      ) : null}

      <Modal open={open} title={editingId ? 'Chỉnh sửa trang trại' : 'Tạo trang trại'} wide onClose={() => { if (!saving) setOpen(false) }}>
        <form className="space-y-4" onSubmit={onSubmit}>
          <ErrorBox message={formError || (boundary && !validDraft ? 'Vui lòng vẽ ranh giới có các cạnh không giao nhau.' : '')} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Tên" value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={150} required />
            <Input label="Địa chỉ" value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })} maxLength={255} />
          </div>
          <Textarea label="Mô tả" value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} />
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Input label="Vĩ độ" type="number" step="any" min={-90} max={90} value={form.latitude ?? ''} onChange={e => setForm({ ...form, latitude: e.target.value === '' ? undefined : e.target.valueAsNumber })} />
            <Input label="Kinh độ" type="number" step="any" min={-180} max={180} value={form.longitude ?? ''} onChange={e => setForm({ ...form, longitude: e.target.value === '' ? undefined : e.target.valueAsNumber })} />
            <div className="col-span-2 sm:col-span-1">
              <Button variant="outline" disabled={!location || drawing} onClick={() => { if (location) setDestination({ point: location }) }}>Đến vị trí</Button>
            </div>
          </div>
          <FarmZoneMap
            center={initialCenter}
            fitBoundary={initialBoundary}
            destination={destination}
            points={marker ? [{ id: 'center', lat: marker[0], lng: marker[1] }] : []}
            editor={{ value: boundary, onChange: setBoundary, onBusyChange: setDrawing }}
            onPickCenter={([latitude, longitude]) => setForm(current => ({ ...current, latitude, longitude }))}
            height={340}
          />
          <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl bg-stone-50 px-4 py-3 text-sm">
            <div><dt className="text-muted">Diện tích (ha)</dt><dd>{hectares?.toFixed(2) ?? '—'}</dd></div>
            <div><dt className="text-muted">Tọa độ tâm sẽ lưu</dt><dd>{center ? center.map(value => value.toFixed(6)).join(', ') : '—'}</dd></div>
          </dl>
          {hectares === 0 && <p className="text-sm text-amber-800">Diện tích sau khi làm tròn là 0,00 ha. Hãy vẽ ranh giới có diện tích ít nhất 0,005 ha để lưu.</p>}
          {center && location && (center[0] !== location[0] || center[1] !== location[1]) && (
            <p className="text-sm text-muted">Vị trí đã chọn nằm ngoài ranh giới. Hệ thống sẽ tính tọa độ tâm dựa trên ranh giới đã vẽ.</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button>
            <Button type="submit" disabled={saving || drawing || !validDraft || !hectares}>{saving ? 'Đang lưu...' : 'Lưu'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
