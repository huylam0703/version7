import { useEffect, useState, type FormEvent } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { sensorNodeApi } from '../../api/farm-device/sensorNodeApi'
import { sensorTypeApi } from '../../api/farm-device/sensorTypeApi'
import { getErrorMessage } from '../../api/errorHandler'
import type { Zone, Farm } from '../../types'
import type {
  SensorTypeDto,
  SensorNodeDto,
  CreateNodeRequest,
  UpdateNodeRequest,
} from '../../types/sensor'
import { containsCenter, defaultFarmMapCenter, isCoordinate, namedBoundary, type Coordinates } from '../../utils/farmZoneGeometry'
import { FarmZoneMap } from '../../components/FarmZoneMap'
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
  nodeStatusBadge,
} from '../../components/Ui'

type NodeForm = Partial<CreateNodeRequest & UpdateNodeRequest>

const initialForm: NodeForm = {
  deviceUid: '',
  name: '',
  zoneId: '',
  authKey: '',
  firmwareVer: '',
  channels: [],
  status: 'ACTIVE',
}

function generateAuthKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

export function NodesPage() {
  const [nodes, setNodes] = useState<SensorNodeDto[]>([])
  const [mapNodes, setMapNodes] = useState<SensorNodeDto[]>([])
  const [sensorTypes, setSensorTypes] = useState<SensorTypeDto[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [zones, setZones] = useState<Zone[]>([])

  const [farmId, setFarmId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [formFarmId, setFormFarmId] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<NodeForm>(initialForm)

  const filterZones = zones.filter(
    z => !farmId || z.farmId === farmId
  )

  const formZones = zones.filter(
    z => z.farmId === formFarmId
  )
  const formFarm = farms.find(f => f.id === formFarmId)
  const formZone = formZones.find(z => z.id === form.zoneId)
  const farmBoundary = formFarm ? namedBoundary(formFarm) : undefined
  const zoneBoundary = formZone ? namedBoundary(formZone) : undefined
  const point: Coordinates | undefined = isCoordinate(form.lat, form.lng) ? [form.lat!, form.lng!] : undefined
  const mapCenter: Coordinates = formZone?.latitude !== undefined && formZone.longitude !== undefined
    ? [formZone.latitude, formZone.longitude]
    : formFarm?.latitude !== undefined && formFarm.longitude !== undefined
      ? [formFarm.latitude, formFarm.longitude]
      : defaultFarmMapCenter
  const mapDestination = { point: mapCenter }
  const currentFarm = farms.find(farm => farm.id === farmId)
  const currentFarmBoundary = currentFarm ? namedBoundary(currentFarm) : undefined
  const mapZones = formZones.flatMap(zone => {
    const boundary = namedBoundary(zone)
    return boundary ? [boundary] : []
  })
  const locationBoundaryNotice = formZone && !zoneBoundary
    ? 'This zone has no valid boundary, so its location cannot be checked against the zone.'
    : formFarm && !farmBoundary
      ? 'This farm has no valid boundary, so its location cannot be checked against the farm.'
      : ''

  async function loadMasterData() {
    try {
      const [farmData, zoneData, typeData] =
        await Promise.all([
          farmApi.list(),
          zoneApi.list(),
          sensorTypeApi.list(),
        ])

      setFarms(farmData)
      setZones(zoneData)
      setSensorTypes(typeData)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  async function load(
    selectedFarmId = farmId,
    selectedZoneId = zoneId
  ) {
    try {
      setLoading(true)
      setError('')

      const params = {
        farmId: selectedFarmId || undefined,
        zoneId: selectedZoneId || undefined,
        pageSize: 100,
      }

      const firstPage = await sensorNodeApi.list({
        ...params,
        page: 1,
      })

      const items = [...firstPage.items]

      const totalPages = Math.ceil(
        firstPage.total / firstPage.pageSize
      )

      for (let page = 2; page <= totalPages; page++) {
        const result = await sensorNodeApi.list({
          ...params,
          page,
        })

        items.push(...result.items)
      }

      setNodes(items)
    } catch (e) {
      setNodes([])
      setError(getErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  async function loadMapNodes(selectedFarmId: string) {
    try {
      const first = await sensorNodeApi.list({ farmId: selectedFarmId, page: 1, pageSize: 100 })
      const items = [...first.items]
      for (let page = 2; page <= Math.ceil(first.total / first.pageSize); page++) {
        items.push(...(await sensorNodeApi.list({ farmId: selectedFarmId, page, pageSize: 100 })).items)
      }
      setMapNodes(items)
    } catch {
      setMapNodes([])
    }
  }

  useEffect(() => {
    void loadMasterData()
  }, [])

  useEffect(() => {
    void load(farmId, zoneId)
  }, [farmId, zoneId])

  useEffect(() => {
    if (open && formFarmId) void loadMapNodes(formFarmId)
  }, [open, formFarmId])

  function openCreate() {
    const selectedZone = zones.find(zone => zone.id === zoneId)
    setEditingId(null)
    setFormError('')
    const selectedFarmId = farmId || selectedZone?.farmId || ''
    setFormFarmId(selectedFarmId)
    if (!selectedFarmId) setMapNodes([])

    setForm({
      ...initialForm,
      zoneId: zoneId,
      authKey: generateAuthKey(),
      channels: [
        {
          typeId: '',
          channelNo: 0,
          calibrationOffset: 0,
        },
      ],
    })

    setOpen(true)
  }

  async function openEdit(id: string) {
    try {
      setError('')
      setFormError('')

      const node = await sensorNodeApi.get(id)

      setEditingId(node.nodeId)
      setFormFarmId(node.farmId)

      setForm({
        deviceUid: node.deviceUid,
        name: node.name,
        zoneId: node.zoneId,
        lat: node.lat ?? undefined,
        lng: node.lng ?? undefined,
        firmwareVer: node.firmwareVer ?? undefined,
        status: node.status,
        installedAt: node.installedAt ?? undefined,
        endpointUrl: node.endpointUrl ?? undefined,
        connectionType: (node.connectionType ?? undefined) as CreateNodeRequest['connectionType'],
        channels: node.channels.map(c => ({
          typeId: c.typeId,
          channelNo: c.channelNo,
          calibrationOffset: c.calibrationOffset,
        })),
      })

      setOpen(true)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  function addChannel() {
    setForm(prev => {
      const channels = prev.channels ?? []

      const channelNo = Array.from(
        { length: 256 },
        (_, index) => index
      ).find(no => !channels.some(c => c.channelNo === no))

      if (channelNo === undefined) return prev

      return {
        ...prev,
        channels: [
          ...channels,
          {
            typeId: '',
            channelNo,
            calibrationOffset: 0,
          },
        ],
      }
    })
  }

  function removeChannel(index: number) {
    setForm(prev => ({
      ...prev,
      channels: (prev.channels ?? []).filter(
        (_, i) => i !== index
      ),
    }))
  }

  function updateChannel(
    index: number,
    value: Partial<CreateNodeRequest['channels'][number]>
  ) {
    setForm(prev => ({
      ...prev,
      channels: (prev.channels ?? []).map((channel, i) =>
        i === index
          ? { ...channel, ...value }
          : channel
      ),
    }))
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()

    if (saving) return

    setFormError('')

    if (!form.name?.trim() || !form.zoneId) {
      setFormError('Please enter name and select a zone.')
      return
    }

    const hasLocation = form.lat !== undefined || form.lng !== undefined
    if ((!editingId || hasLocation) && !isCoordinate(form.lat, form.lng)) {
      setFormError('Choose a map location or enter valid latitude and longitude before saving.')
      return
    }

    if (!formFarm || !formZone || formZone.farmId !== formFarm.id) {
      setFormError('The selected zone does not belong to the selected farm.')
      return
    }

    if (hasLocation && zoneBoundary && !containsCenter(zoneBoundary.polygon, [form.lat!, form.lng!])) {
      setFormError('Sensor Node must be located within the selected zone.')
      return
    }

    if (hasLocation && farmBoundary && !containsCenter(farmBoundary.polygon, [form.lat!, form.lng!])) {
      setFormError('Sensor Node must be located within the selected farm.')
      return
    }

    if (!!form.connectionType !== !!form.endpointUrl?.trim()) {
      setFormError('Connection type and endpoint URL must be provided together.')
      return
    }

    try {
      setSaving(true)

      if (editingId) {
        const body: UpdateNodeRequest = {
          name: form.name.trim(),
          zoneId: form.zoneId,
          lat: form.lat,
          lng: form.lng,
          firmwareVer: form.firmwareVer,
          status: form.status,
          endpointUrl: form.endpointUrl,
          connectionType: form.connectionType,
        }

        await sensorNodeApi.update(editingId, body)
      } else {
        const channels = form.channels ?? []

        if (!form.deviceUid?.trim()) {
          setFormError('Device UID is required.')
          return
        }

        if (
          !form.authKey ||
          form.authKey.length < 16 ||
          form.authKey.length > 72
        ) {
          setFormError(
            'Authentication key must contain 16–72 characters.'
          )
          return
        }

        if (
          channels.length === 0 ||
          channels.some(c => !c.typeId)
        ) {
          setFormError(
            'Please configure at least one sensor channel.'
          )
          return
        }

        if (
          new Set(channels.map(c => c.channelNo)).size
          !== channels.length
        ) {
          setFormError('Channel numbers must be unique.')
          return
        }

        const body: CreateNodeRequest = {
          deviceUid: form.deviceUid.trim(),
          name: form.name.trim(),
          zoneId: form.zoneId,
          authKey: form.authKey,
          lat: form.lat,
          lng: form.lng,
          firmwareVer: form.firmwareVer,
          installedAt: form.installedAt,
          connectionType: form.connectionType,
          endpointUrl: form.endpointUrl,
          channels,
        }

        await sensorNodeApi.create(body)
      }

      setOpen(false)
      setForm(initialForm)
      setFarmId(formFarm.id)
      setZoneId(form.zoneId)
    } catch (e) {
      setFormError(getErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Sensor node management"
        description="Register nodes and assign them to farm zones."
        actions={
          <Button onClick={openCreate}>
            Register node
          </Button>
        }
      />

      <ErrorBox message={error} />

      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Farm"
            value={farmId}
            onChange={e => {
              setFarmId(e.target.value)
              setZoneId('')
            }}
          >
            <option value="">All farms</option>

            {farms.map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>

          <Select
            label="Zone"
            value={zoneId}
            onChange={e => setZoneId(e.target.value)}
          >
            <option value="">All zones</option>

            {filterZones.map(z => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      <Card>
        <div className="mb-4">
          <h2 className="mb-1 font-medium">Node locations</h2>
          <p className="mb-3 text-sm text-muted">Registered sensor nodes in the current farm filter.</p>
          <FarmZoneMap
            center={defaultFarmMapCenter}
            fitBoundary={currentFarmBoundary?.polygon}
            fitPoints
            points={nodes.flatMap(node => node.lat !== null && node.lng !== null ? [{ id: node.nodeId, lat: node.lat, lng: node.lng, popup: `${node.name} · ${zones.find(zone => zone.id === node.zoneId)?.name || 'Zone'} · ${node.deviceUid} · ${node.status}` }] : [])}
            zones={zones.filter(zone => !farmId || zone.farmId === farmId).flatMap(zone => {
              const boundary = namedBoundary(zone)
              return boundary ? [boundary] : []
            })}
            farm={currentFarmBoundary}
            height={360}
          />
          {nodes.some(node => node.lat === null || node.lng === null) && <p className="mt-2 text-xs text-muted">Some registered nodes have no coordinates and are omitted from the map.</p>}
        </div>
        {loading ? (
          <p className="py-4 text-center">
            Loading nodes...
          </p>
        ) : error && nodes.length === 0 ? (
          <div className="py-4 text-center">
            <Button
              variant="outline"
              onClick={() => {
                void loadMasterData()
                void load()
              }}
            >
              Retry
            </Button>
          </div>
        ) : nodes.length === 0 ? (
          <Empty text="No sensor nodes found." />
        ) : (
          <Table
            headers={[
              'Device UID',
              'Name',
              'Farm',
              'Zone',
              'Sensor Channels',
              'Firmware',
              'Status',
              'Actions',
            ]}
          >
            {nodes.map(n => (
              <tr key={n.nodeId}>
                <td className="px-3 py-2">
                  {n.deviceUid}
                </td>

                <td className="px-3 py-2">
                  {n.name}
                </td>

                <td className="px-3 py-2">
                  {farms.find(f => f.id === n.farmId)?.name || '—'}
                </td>

                <td className="px-3 py-2">
                  {zones.find(z => z.id === n.zoneId)?.name || '—'}
                </td>

                <td className="px-3 py-2">
                  {n.channels.map(c => (
                    <div key={c.channelId}>
                      CH{c.channelNo}: {
                        sensorTypes.find(
                          t => t.typeId === c.typeId
                        )?.name || c.typeCode
                      }
                    </div>
                  ))}

                  {n.channels.length === 0 && '—'}
                </td>

                <td className="px-3 py-2">
                  {n.firmwareVer || '—'}
                </td>

                <td className="px-3 py-2">
                  {nodeStatusBadge(n.status)}
                </td>

                <td className="px-3 py-2">
                  <button
                    className="text-brand"
                    onClick={() => openEdit(n.nodeId)}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal
        open={open}
        title={editingId ? 'Edit node' : 'Register node'}
        onClose={() => {
          if (!saving) setOpen(false)
        }}
        wide
      >
        <form className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]" onSubmit={onSubmit}>
          <div className="space-y-3 lg:order-2">
            <ErrorBox message={formError} />
            <FarmZoneMap
              center={mapCenter}
              fitBoundary={zoneBoundary?.polygon ?? farmBoundary?.polygon}
              destination={!zoneBoundary ? mapDestination : undefined}
              farm={farmBoundary}
              zones={mapZones}
              selectedZoneId={form.zoneId}
              points={mapNodes.flatMap(node => node.lat !== null && node.lng !== null ? [{ id: node.nodeId, lat: node.lat, lng: node.lng, popup: `${node.name} · ${zones.find(zone => zone.id === node.zoneId)?.name || 'Zone'} · ${node.deviceUid} · ${node.status}` }] : [])}
              nodeLocation={point}
              onNodeLocationChange={location => setForm(prev => ({ ...prev, lat: location[0], lng: location[1] }))}
              height={420}
            />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <Badge color="orange">Farm</Badge><Badge color="blue">Selected zone</Badge><Badge color="gray">Registered nodes</Badge><Badge color="green">New node</Badge>
            </div>
            {locationBoundaryNotice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{locationBoundaryNotice} Enter or select a valid coordinate; registration remains available with this limitation.</p>}
          </div>

          <div className="space-y-3 lg:order-1">

          <Input
            label="Device UID"
            value={form.deviceUid || ''}
            maxLength={50}
            disabled={!!editingId}
            onChange={e =>
              setForm({
                ...form,
                deviceUid: e.target.value,
              })
            }
            required
          />

          <Input
            label="Name"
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
            label="Farm"
            value={formFarmId}
            onChange={e => {
              const selectedFarmId = e.target.value
              setFormFarmId(selectedFarmId)
              if (!selectedFarmId) setMapNodes([])
              setForm({
                ...form,
                zoneId: '',
                lat: undefined,
                lng: undefined,
              })
            }}
            required
          >
            <option value="">Select farm</option>

            {farms.map(f => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>

          <Select
            label="Zone"
            value={form.zoneId || ''}
            disabled={!formFarmId}
            onChange={e =>
              setForm({
                ...form,
                zoneId: e.target.value,
                lat: undefined,
                lng: undefined,
              })
            }
            required
          >
            <option value="">Select zone</option>

            {formZones.map(z => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Latitude"
              type="number"
              step="any"
              min={-90}
              max={90}
              value={form.lat ?? ''}
              onChange={e =>
                setForm({
                  ...form,
                  lat: e.target.value === ''
                    ? undefined
                    : Number(e.target.value),
                })
              }
            />

            <Input
              label="Longitude"
              type="number"
              step="any"
              min={-180}
              max={180}
              value={form.lng ?? ''}
              onChange={e =>
                setForm({
                  ...form,
                  lng: e.target.value === ''
                    ? undefined
                    : Number(e.target.value),
                })
              }
            />
          </div>

          <Input
            label="Firmware version"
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
            label="Endpoint URL (optional)"
            value={form.endpointUrl || ''}
            maxLength={255}
            onChange={e => setForm({ ...form, endpointUrl: e.target.value })}
          />

          <Select
            label="Connection type (optional)"
            value={form.connectionType || ''}
            onChange={e => setForm({ ...form, connectionType: (e.target.value || undefined) as CreateNodeRequest['connectionType'] })}
          >
            <option value="">Not configured</option>
            <option value="HTTP">HTTP</option>
            <option value="HTTPS">HTTPS</option>
            <option value="MQTT">MQTT</option>
            <option value="TCP">TCP</option>
          </Select>

          {editingId && (
            <Select
              label="Status"
              value={form.status || 'ACTIVE'}
              onChange={e =>
                setForm({
                  ...form,
                  status: e.target.value as SensorNodeDto['status'],
                })
              }
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="LOST">Lost</option>
            </Select>
          )}

          {!editingId && (
            <div>
              <Input
                label="Authentication key"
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

              <button
                type="button"
                className="mt-1 text-sm text-brand"
                onClick={() =>
                  setForm({
                    ...form,
                    authKey: generateAuthKey(),
                  })
                }
              >
                Generate new key
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium">
                Sensor channels
              </span>

              {!editingId && (
                <Button
                  variant="outline"
                  onClick={addChannel}
                >
                  Add channel
                </Button>
              )}
            </div>

            {(form.channels ?? []).map((channel, index) => (
              <div
                key={index}
                className="space-y-2 rounded-xl border border-line p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Channel {channel.channelNo}
                  </span>

                  {!editingId && (
                    <button
                      type="button"
                      className="text-sm text-red-600"
                      onClick={() => removeChannel(index)}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <Select
                  label="Sensor type"
                  value={channel.typeId}
                  disabled={!!editingId}
                  onChange={e =>
                    updateChannel(index, {
                      typeId: e.target.value,
                    })
                  }
                  required
                >
                  <option value="">Select sensor type</option>

                  {sensorTypes.map(type => (
                    <option
                      key={type.typeId}
                      value={type.typeId}
                    >
                      {type.name} ({type.unit})
                    </option>
                  ))}
                </Select>

                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="Channel number"
                    type="number"
                    min={0}
                    max={255}
                    value={channel.channelNo}
                    disabled={!!editingId}
                    onChange={e =>
                      updateChannel(index, {
                        channelNo: Number(e.target.value),
                      })
                    }
                    required
                  />

                  <Input
                    label="Calibration offset"
                    type="number"
                    step="any"
                    value={channel.calibrationOffset ?? 0}
                    disabled={!!editingId}
                    onChange={e =>
                      updateChannel(index, {
                        calibrationOffset: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}
