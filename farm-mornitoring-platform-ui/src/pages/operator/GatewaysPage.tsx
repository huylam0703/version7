import { useEffect, useState, type FormEvent } from 'react'
import { gatewayApi } from '../../api/farm-device/gatewayApi'
import { uavApi } from '../../api/farm-device/uavApi'
import { farmApi } from '../../api/farm-device/farmApi'
import { getErrorMessage } from '../../api/errorHandler'
import type { Gateway, GatewayStatus } from '../../types/gateway'
import type { Uav } from '../../types/uav'
import type { Farm } from '../../types'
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

type GatewayForm = Partial<Gateway> & {
  authKey?: string
}

const initialForm: GatewayForm = {
  code: '',
  name: '',
  uavId: '',
  hwModel: '',
  firmwareVer: '',
  storageMb: undefined,
  status: 'ready',
  authKey: '',
}

const statusLabels: Record<GatewayStatus, string> = {
  ready: 'Sẵn sàng',
  in_use: 'Đang sử dụng',
  maintenance: 'Đang bảo trì',
  retired: 'Đã ngừng sử dụng',
}

function generateAuthKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))

  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

export function GatewaysPage() {
  const [items, setItems] = useState<Gateway[]>([])
  const [uavs, setUavs] = useState<Uav[]>([])
  const [farms, setFarms] = useState<Farm[]>([])

  const [farmId, setFarmId] = useState('')
  const [uavId, setUavId] = useState('')
  const [status, setStatus] = useState<GatewayStatus | ''>('')

  const [formFarmId, setFormFarmId] = useState('')
  const [originalGateway, setOriginalGateway] =
    useState<Gateway | null>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<GatewayForm>(initialForm)

  const isBusy = originalGateway?.status === 'in_use'

  const filterUavs = uavs.filter(
    u => !farmId || u.farmId === farmId
  )

  const formUavs = uavs.filter(
    u => !formFarmId || u.farmId === formFarmId
  )

  const visibleItems = items.filter(gateway => {
    if (uavId && gateway.uavId !== uavId) return false
    if (farmId && !uavs.some(uav => uav.id === gateway.uavId && uav.farmId === farmId)) return false
    return true
  })

  async function loadMasterData() {
    try {
      const [farmData, uavData] = await Promise.all([
        farmApi.list(),
        uavApi.list(),
      ])

      setFarms(farmData)
      setUavs(uavData)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  async function load() {
    try {
      setLoading(true)
      setError('')

      const data = await gatewayApi.list(undefined, status || undefined)

      setItems(data)
    } catch (e) {
      setItems([])
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMasterData()
  }, [])

  useEffect(() => {
    void load()
  }, [farmId, uavId, status])

  function openCreate() {
    setEditingId(null)
    setOriginalGateway(null)
    setFormError('')
    setFormFarmId(farmId)

    setForm({
      ...initialForm,
      uavId,
      authKey: generateAuthKey(),
    })

    setOpen(true)
  }

  async function openEdit(id: string) {
    try {
      setError('')
      setFormError('')

      const gateway = await gatewayApi.get(id)

      const linkedUav = uavs.find(
        u => u.id === gateway.uavId
      )

      setEditingId(gateway.id)
      setOriginalGateway(gateway)
      setFormFarmId(linkedUav?.farmId || '')

      setForm({
        ...gateway,
        uavId: gateway.uavId || '',
      })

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
      setFormError('Vui lòng nhập tên bộ thu.')
      return
    }

    if (!editingId && !form.code?.trim()) {
      setFormError('Vui lòng nhập mã định danh bộ thu.')
      return
    }

    if (
      form.storageMb !== undefined &&
      (
        !Number.isInteger(form.storageMb) ||
        form.storageMb <= 0 ||
        form.storageMb > 2147483647
      )
    ) {
      setFormError('Dung lượng lưu trữ phải là số nguyên dương.')
      return
    }

    try {
      setSaving(true)

      if (editingId) {
        const body: Partial<Gateway> = {
          name: form.name.trim(),
          hwModel: form.hwModel?.trim(),
          firmwareVer: form.firmwareVer?.trim(),
          storageMb: form.storageMb,
        }

        if (!isBusy) {
          if (
            (form.uavId || '') !==
            (originalGateway?.uavId || '')
          ) {
            body.uavId = form.uavId || ''
          }

          if (
            form.status !== originalGateway?.status &&
            form.status !== 'in_use'
          ) {
            body.status = form.status
          }
        }

        await gatewayApi.update(editingId, body)
      } else {
        if (
          !form.authKey ||
          form.authKey.length < 16 ||
          form.authKey.length > 72
        ) {
          setFormError(
            'Khóa xác thực phải có từ 16 đến 72 ký tự.'
          )
          return
        }

        await gatewayApi.create({
          code: form.code?.trim(),
          name: form.name.trim(),
          uavId: form.uavId || undefined,
          hwModel: form.hwModel?.trim(),
          firmwareVer: form.firmwareVer?.trim(),
          storageMb: form.storageMb,
          authKey: form.authKey,
        })
      }

      setOpen(false)
      setForm(initialForm)
      setOriginalGateway(null)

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
        title="Quản lý bộ thu di động"
        description="Quản lý các bộ thu dữ liệu gắn với UAV."
        actions={
          <Button onClick={openCreate}>
            Thêm bộ thu
          </Button>
        }
      />

      <ErrorBox message={error} />

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Trang trại"
            value={farmId}
            onChange={e => {
              setFarmId(e.target.value)
              setUavId('')
            }}
          >
            <option value="">Tất cả trang trại</option>

            {farms.map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>

          <Select
            label="UAV"
            value={uavId}
            onChange={e => setUavId(e.target.value)}
          >
            <option value="">Tất cả UAV</option>

            {filterUavs.map(u => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>

          <Select
            label="Trạng thái"
            value={status}
            onChange={e =>
              setStatus(e.target.value as GatewayStatus | '')
            }
          >
            <option value="">Tất cả trạng thái</option>

            {Object.entries(statusLabels).map(
              ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              )
            )}
          </Select>
        </div>
      </Card>

      <Card>
        <p className="mb-3 text-sm text-muted">Hiển thị {visibleItems.length} / {items.length} bộ thu</p>
        {loading ? (
          <p className="py-4 text-center">
            Đang tải bộ thu...
          </p>
        ) : error && items.length === 0 ? (
          <div className="py-4 text-center">
            <Button
              variant="outline"
              onClick={() => {
                void loadMasterData()
                void load()
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : items.length === 0 ? (
          <Empty text="Không tìm thấy bộ thu." />
        ) : visibleItems.length === 0 ? (
          <Empty text="Không có bộ thu phù hợp với bộ lọc đã chọn." />
        ) : (
          <Table
            headers={[
              'Mã định danh bộ thu',
              'Tên',
              'Trang trại',
              'UAV',
              'Phần cứng',
              'Phần mềm thiết bị',
              'Dung lượng',
              'Trạng thái',
              'Thao tác',
            ]}
          >
            {visibleItems.map(g => {
              const linkedUav = uavs.find(
                u => u.id === g.uavId
              )

              const linkedFarm = farms.find(
                f => f.id === linkedUav?.farmId
              )

              return (
                <tr key={g.id}>
                  <td className="px-3 py-2">
                    {g.code}
                  </td>

                  <td className="px-3 py-2">
                    {g.name}
                  </td>

                  <td className="px-3 py-2">
                    {linkedFarm?.name || '—'}
                  </td>

                  <td className="px-3 py-2">
                    {linkedUav?.name ||
                      (g.uavId ? g.uavId : 'Chưa liên kết')}
                  </td>

                  <td className="px-3 py-2">
                    {g.hwModel || '—'}
                  </td>

                  <td className="px-3 py-2">
                    {g.firmwareVer || '—'}
                  </td>

                  <td className="px-3 py-2">
                    {g.storageMb != null
                      ? `${g.storageMb} MB`
                      : '—'}
                  </td>

                  <td className="px-3 py-2">
                    {g.status ? (
                      <Badge color={g.status === 'ready' ? 'green' : g.status === 'in_use' ? 'blue' : g.status === 'maintenance' ? 'yellow' : 'gray'}>
                        {statusLabels[g.status] || g.status}
                      </Badge>
                    ) : '—'}
                  </td>

                  <td className="px-3 py-2">
                    <button
                      className="text-brand"
                      onClick={() => openEdit(g.id)}
                    >
                      Chỉnh sửa
                    </button>
                  </td>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>

      <Modal
        open={open}
        title={editingId ? 'Chỉnh sửa bộ thu' : 'Thêm bộ thu'}
        onClose={() => {
          if (!saving) setOpen(false)
        }}
      >
        <form className="space-y-3" onSubmit={onSubmit}>
          <ErrorBox message={formError} />

          {isBusy && (
            <div className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">
              Bộ thu này đang được sử dụng trong một nhiệm vụ.
              Không thể thay đổi UAV liên kết hoặc trạng thái trong lúc này.
            </div>
          )}

          <Input
            label="Mã định danh bộ thu"
            value={form.code || ''}
            maxLength={50}
            disabled={!!editingId}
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

          <Select
            label="Trang trại (lọc UAV)"
            value={formFarmId}
            disabled={isBusy}
            onChange={e => {
              setFormFarmId(e.target.value)
              setForm({
                ...form,
                uavId: '',
              })
            }}
          >
            <option value="">Tất cả trang trại</option>

            {farms.map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
          <p className="-mt-2 text-xs text-muted">Bộ thu được liên kết với trang trại thông qua UAV. Có thể để UAV trống nếu chưa muốn liên kết.</p>

          <Select
            label="UAV"
            value={form.uavId || ''}
            disabled={isBusy}
            onChange={e =>
              setForm({
                ...form,
                uavId: e.target.value,
              })
            }
          >
            <option value="">Chưa liên kết</option>

            {formUavs.map(u => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>

          <Input
            label="Mẫu phần cứng"
            value={form.hwModel || ''}
            maxLength={100}
            onChange={e =>
              setForm({
                ...form,
                hwModel: e.target.value,
              })
            }
          />

          <Input
            label="Phiên bản phần mềm thiết bị"
            value={form.firmwareVer || ''}
            maxLength={20}
            onChange={e =>
              setForm({
                ...form,
                firmwareVer: e.target.value,
              })
            }
          />

          <Input
            label="Dung lượng (MB)"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            value={form.storageMb ?? ''}
            onChange={e =>
              setForm({
                ...form,
                storageMb:
                  e.target.value === ''
                    ? undefined
                    : Number(e.target.value),
              })
            }
          />

          {editingId && (
            <Select
              label="Trạng thái"
              value={form.status || 'ready'}
              disabled={isBusy}
              onChange={e =>
                setForm({
                  ...form,
                  status: e.target.value as GatewayStatus,
                })
              }
            >
              <option value="ready">Sẵn sàng</option>
              <option value="maintenance">Đang bảo trì</option>
              <option value="retired">Đã ngừng sử dụng</option>

              {isBusy && (
                <option value="in_use">Đang sử dụng</option>
              )}
            </Select>
          )}

          {!editingId && (
            <div>
              <Input
                label="Khóa xác thực"
                value={form.authKey || ''}
                minLength={16}
                maxLength={72}
                onChange={e =>
                  setForm({
                    ...form,
                    authKey: e.target.value,
                  })
                }
                required
              />

              <div className="mt-2 flex gap-3">
                <button
                  type="button"
                  className="text-sm text-brand"
                  onClick={() =>
                    setForm({
                      ...form,
                      authKey: generateAuthKey(),
                    })
                  }
                >
                  Tạo khóa mới
                </button>

                <button
                  type="button"
                  className="text-sm text-brand"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        form.authKey || ''
                      )
                    } catch {
                      setFormError(
                        'Không thể sao chép khóa xác thực.'
                      )
                    }
                  }}
                >
                  Sao chép khóa
                </button>
              </div>

              <p className="mt-2 text-xs text-gray-500">
                Lưu khóa này ở nơi an toàn trước khi đăng ký. Khóa sẽ không được hiển thị lại sau khi tạo bộ thu.
              </p>
            </div>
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
