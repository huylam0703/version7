
import { useEffect, useState, type FormEvent } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { uavApi } from '../../api/farm-device/uavApi'
import { getErrorMessage } from '../../api/errorHandler'
import type { Farm } from '../../types'
import type { Uav, UavStatus } from '../../types/uav'
import { FarmZoneMap } from '../../components/FarmZoneMap'
import { containsCenter, defaultFarmMapCenter, isCoordinate, namedBoundary } from '../../utils/farmZoneGeometry'
import {
  Button,
  Badge,
  Card,
  Empty,
  ErrorBox,
  Input,
  Modal,
  PageHeader,
  Select,
  Table,
} from '../../components/Ui'

const initialForm: Partial<Uav> = {
  farmId: '',
  code: '',
  name: '',
  model: '',
  maxFlightMin: undefined,
  status: 'ready',
}

const statusLabels: Record<UavStatus, string> = {
  ready: 'Sẵn sàng',
  in_mission: 'Đang thực hiện nhiệm vụ',
  maintenance: 'Đang bảo trì',
  retired: 'Đã ngừng sử dụng',
}

export function UavsPage() {
  const [items, setItems] = useState<Uav[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [farmId, setFarmId] = useState('')
  const [status, setStatus] = useState<UavStatus | ''>('')
  const [search, setSearch] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Partial<Uav>>(initialForm)
  const [pickingHome, setPickingHome] = useState(false)

  async function loadFarms() {
    try {
      const data = await farmApi.list()
      setFarms(data)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  async function load(selectedFarmId = farmId) {
    try {
      setLoading(true)
      setError('')

      const data = await uavApi.list(selectedFarmId || undefined, status || undefined)

      setItems(data)
    } catch (e) {
      setItems([])
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadFarms()
  }, [])

  useEffect(() => {
    void load(farmId)
  }, [farmId, status])

  const visibleItems = items.filter(uav => {
    const query = search.trim().toLocaleLowerCase()
    return !query || [uav.name, uav.code, uav.model]
      .some(value => value?.toLocaleLowerCase().includes(query))
  })
  const selectedFarm = farms.find(item => item.id === form.farmId)
  const homeBoundary = selectedFarm ? namedBoundary(selectedFarm) : undefined
  const homeMapCenter = isCoordinate(selectedFarm?.latitude, selectedFarm?.longitude)
    ? [selectedFarm!.latitude!, selectedFarm!.longitude!] as [number, number]
    : defaultFarmMapCenter
  const homeMapPoints = isCoordinate(form.homeLat, form.homeLng) ? [{
    id: 'uav-home', lat: form.homeLat!, lng: form.homeLng!, kind: 'home' as const,
    popup: `Home UAV · ${form.homeLat!.toFixed(6)}, ${form.homeLng!.toFixed(6)}`,
  }] : []

  function setHomePoint(point: [number, number]) {
    if (homeBoundary && !containsCenter(homeBoundary.polygon, point)) {
      setFormError('Điểm Home phải nằm trong ranh giới trang trại.')
      return
    }
    setFormError('')
    setForm(current => ({ ...current, homeLat: point[0], homeLng: point[1] }))
    setPickingHome(false)
  }

  function openCreate() {
    setEditingId(null)
    setFormError('')
    setPickingHome(false)

    setForm({
      ...initialForm,
      farmId: farms.some(farm => farm.id === farmId && farm.isActive) ? farmId : '',
    })

    setOpen(true)
  }

  async function openEdit(id: string) {
    try {
      setError('')
      setFormError('')

      const uav = await uavApi.get(id)

      setEditingId(uav.id)
      setForm(uav)
      setPickingHome(false)
      setOpen(true)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()

    if (saving) return

    setFormError('')

    if (!form.name?.trim()) {
      setFormError('Vui lòng nhập tên UAV.')
      return
    }

    if (!isCoordinate(form.homeLat, form.homeLng)) {
      setFormError('Vui lòng chọn điểm Home của UAV trên bản đồ trang trại.')
      return
    }
    if (form.name.trim().length > 100) {
      setFormError('Tên UAV không được vượt quá 100 ký tự.')
      return
    }

    if (!editingId) {
      if (!form.farmId) {
        setFormError('Vui lòng chọn trang trại.')
        return
      }

      if (!form.code?.trim()) {
        setFormError('Vui lòng nhập số sê-ri.')
        return
      }
      if (form.code.trim().length > 50) {
        setFormError('Số sê-ri không được vượt quá 50 ký tự.')
        return
      }
    }

    if (
      form.maxFlightMin !== undefined &&
      (
        !Number.isInteger(form.maxFlightMin) ||
        form.maxFlightMin <= 0 ||
        form.maxFlightMin > 32767
      )
    ) {
      setFormError('Thời gian bay tối đa phải là số nguyên dương.')
      return
    }

    try {
      setSaving(true)

      if (editingId) {
        await uavApi.update(editingId, {
          name: form.name.trim(),
          model: form.model?.trim(),
          maxFlightMin: form.maxFlightMin,
          status: form.status,
          homeLat: form.homeLat,
          homeLng: form.homeLng,
        })
      } else {
        await uavApi.create({
          farmId: form.farmId,
          code: form.code?.trim(),
          name: form.name.trim(),
          model: form.model?.trim(),
          maxFlightMin: form.maxFlightMin,
          homeLat: form.homeLat,
          homeLng: form.homeLng,
        })
      }

      setOpen(false)
      setForm(initialForm)

      await load()
    } catch (e) {
      setFormError(getErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Quản lý UAV"
        description="Đăng ký UAV dùng để thu thập dữ liệu. Ứng dụng này không điều khiển chuyến bay."
        actions={
          <Button onClick={openCreate}>
            Thêm UAV
          </Button>
        }
      />

      <ErrorBox message={error} />

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select label="Trang trại" value={farmId} onChange={e => setFarmId(e.target.value)}>
            <option value="">Tất cả trang trại</option>
            {farms.map(f => <option key={f.id} value={f.id}>{f.name}{f.isActive ? '' : ' (Ngừng hoạt động)'}</option>)}
          </Select>
          <Select label="Trạng thái UAV" value={status} onChange={e => setStatus(e.target.value as UavStatus | '')}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Input label="Tìm UAV" type="search" value={search} placeholder="Tên, số sê-ri hoặc mẫu thiết bị" onChange={e => setSearch(e.target.value)} />
        </div>
      </Card>

      <Card>
        <p className="mb-3 text-sm text-muted">Hiển thị {visibleItems.length} / {items.length} UAV</p>
        {loading ? (
          <p className="py-4 text-center">
            Đang tải UAV...
          </p>
        ) : error && items.length === 0 ? (
          <div className="py-4 text-center">
            <Button
              variant="outline"
              onClick={() => {
                void loadFarms()
                void load()
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : items.length === 0 ? (
          <Empty text="Không tìm thấy UAV." />
        ) : visibleItems.length === 0 ? (
          <Empty text="Không có UAV phù hợp với nội dung tìm kiếm." />
        ) : (
          <Table
            headers={[
              'Số sê-ri',
              'Tên',
              'Trang trại',
              'Mẫu thiết bị',
              'Thời gian bay tối đa',
              'Tọa độ Home',
              'Trạng thái',
              'Thao tác',
            ]}
          >
            {visibleItems.map(u => (
              <tr key={u.id}>
                <td className="px-3 py-2">
                  {u.code}
                </td>

                <td className="px-3 py-2">
                  {u.name}
                </td>

                <td className="px-3 py-2">
                  {farms.find(f => f.id === u.farmId)?.name || '—'}
                </td>

                <td className="px-3 py-2">
                  {u.model || '—'}
                </td>

                <td className="px-3 py-2">
                  {u.maxFlightMin != null
                    ? `${u.maxFlightMin} phút`
                    : '—'}
                </td>

                <td className="px-3 py-2 whitespace-nowrap">
                  {isCoordinate(u.homeLat, u.homeLng)
                    ? `${u.homeLat!.toFixed(6)}, ${u.homeLng!.toFixed(6)}`
                    : 'Chưa thiết lập'}
                </td>

                <td className="px-3 py-2">
                  {u.status ? (
                    <Badge color={u.status === 'ready' ? 'green' : u.status === 'in_mission' ? 'blue' : u.status === 'maintenance' ? 'yellow' : 'gray'}>
                      {statusLabels[u.status] || u.status}
                    </Badge>
                  ) : '—'}
                </td>

                <td className="px-3 py-2">
                  <button
                    className="text-brand"
                    onClick={() => openEdit(u.id)}
                  >
                    Chỉnh sửa
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal
        open={open}
        title={editingId ? 'Chỉnh sửa UAV' : 'Thêm UAV'}
        onClose={() => {
          if (!saving) setOpen(false)
        }}
      >
        <form className="space-y-3" onSubmit={onSubmit}>
          <ErrorBox message={formError} />

          <Select
            label="Trang trại"
            value={form.farmId || ''}
            disabled={!!editingId}
            onChange={e =>
              setForm({
                ...form,
                farmId: e.target.value,
              })
            }
            required
          >
            <option value="">Chọn trang trại</option>

            {farms.filter(f => f.isActive).map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>

          <Input
            label="Số sê-ri"
            value={form.code || ''}
            disabled={!!editingId}
            maxLength={50}
            onChange={e =>
              setForm({
                ...form,
                code: e.target.value,
              })
            }
            required
          />

          <Input
            label="Tên"
            value={form.name || ''}
            maxLength={100}
            onChange={e =>
              setForm({
                ...form,
                name: e.target.value,
              })
            }
            required
          />

          <Input
            label="Mẫu thiết bị"
            value={form.model || ''}
            maxLength={100}
            onChange={e =>
              setForm({
                ...form,
                model: e.target.value,
              })
            }
          />

          <Input
            label="Thời gian bay tối đa (phút)"
            type="number"
            min={1}
            max={32767}
            step={1}
            value={form.maxFlightMin ?? ''}
            onChange={e =>
              setForm({
                ...form,
                maxFlightMin:
                  e.target.value === ''
                    ? undefined
                    : Number(e.target.value),
              })
            }
          />

          <section className="space-y-2 rounded-xl border border-line p-3">
            <div>
              <p className="text-sm font-medium">Điểm Home cố định</p>
              <p className="text-xs text-muted">UAV sẽ xuất phát và quay về tọa độ này trong mỗi nhiệm vụ.</p>
            </div>
            <Button type="button" variant={pickingHome ? 'primary' : 'outline'} disabled={!form.farmId} onClick={() => { setFormError(''); setPickingHome(value => !value) }}>
              {pickingHome ? 'Hủy chọn điểm' : isCoordinate(form.homeLat, form.homeLng) ? 'Đổi điểm Home' : 'Chọn trên bản đồ'}
            </Button>
            {isCoordinate(form.homeLat, form.homeLng) && <p className="text-xs text-muted">{form.homeLat!.toFixed(6)}, {form.homeLng!.toFixed(6)}</p>}
            {pickingHome && <p className="text-xs text-brand">Nhấn vào vị trí hợp lệ trong trang trại để đặt Home.</p>}
            {form.farmId && <FarmZoneMap
              center={homeMapCenter}
              fitBoundary={homeBoundary?.polygon}
              farm={homeBoundary}
              destination={isCoordinate(form.homeLat, form.homeLng) ? { point: [form.homeLat!, form.homeLng!] } : undefined}
              points={homeMapPoints}
              mapClickEnabled={pickingHome}
              onMapClick={setHomePoint}
              height={280}
            />}
          </section>

          {editingId && (
            <Select
              label="Trạng thái"
              value={form.status || 'ready'}
              disabled={form.status === 'in_mission'}
              onChange={e =>
                setForm({
                  ...form,
                  status: e.target.value as UavStatus,
                })
              }
            >
              {Object.entries(statusLabels).filter(([value]) => value !== 'in_mission').map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
              {form.status === 'in_mission' && (
                <option value="in_mission">{statusLabels.in_mission}</option>
              )}
            </Select>
          )}
          {editingId && form.status === 'in_mission' && (
            <p className="text-xs text-amber-700">UAV đang thực hiện nhiệm vụ; không thể thay đổi trạng thái cho đến khi nhiệm vụ kết thúc.</p>
          )}

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Hủy
            </Button>

            <Button type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
