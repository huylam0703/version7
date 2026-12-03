
import { useEffect, useState, type FormEvent } from 'react'
import { isAxiosError } from 'axios'
import { useNavigate, useParams } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import type { Mission } from '../../types'
import {
  Button,
  Card,
  ErrorBox,
  Input,
  PageHeader,
  Textarea,
} from '../../components/Ui'

// Chuyển ISO date sang định dạng datetime-local
function toLocalDateTime(value?: string) {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  const offset = date.getTimezoneOffset()
  const localDate = new Date(date.getTime() - offset * 60000)

  return localDate.toISOString().slice(0, 16)
}

export function MissionEditPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [mission, setMission] = useState<Mission | null>(null)
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [plannedAt, setPlannedAt] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!id) return
    let disposed = false

    const fetchMission = async () => {
      try {
        setError('')

        const data = await missionApi.get(id)
        if (disposed) return

        setMission(data)
        setName(data.name)
        setNotes(data.notes || '')
        setPlannedAt(toLocalDateTime(data.scheduledAt))
      } catch (e) {
        if (!disposed) setError(getErrorMessage(e))
      } finally {
        if (!disposed) setLoading(false)
      }
    }

    fetchMission()
    return () => { disposed = true }
  }, [id])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()

    if (!id || !mission || mission.id !== id || saving ||
      (mission.status !== 'draft' && mission.status !== 'planned')) return

    if (!name.trim()) return setError('Vui lòng nhập tên nhiệm vụ.')
    if (!plannedAt || !Number.isFinite(new Date(plannedAt).getTime()) ||
      new Date(plannedAt).getTime() <= Date.now()) {
      return setError('Thời gian dự kiến phải ở tương lai.')
    }

    try {
      setError('')
      setSaving(true)

      await missionApi.update(id, {
        name,
        notes,
        scheduledAt: plannedAt
          ? new Date(plannedAt).toISOString()
          : undefined,
      })

      navigate(`/missions/${id}`)
    } catch (e) {
      setError(getErrorMessage(e))
      if (isAxiosError(e) && [400, 409, 422].includes(e.response?.status ?? 0)) {
        // Recheck after rejection without discarding the user's form values.
        try {
          const latest = await missionApi.get(id)
          setMission(latest)
          if (latest.status !== 'draft' && latest.status !== 'planned') {
            setError('Trạng thái nhiệm vụ đã thay đổi. Chỉ có thể chỉnh sửa nhiệm vụ ở trạng thái Bản nháp (DRAFT) hoặc Đã lên lịch (PLANNED).')
          }
        } catch {
          // Keep the original update error when the refresh also fails.
        }
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <p className="p-4 text-gray-500">Đang tải nhiệm vụ...</p>
  }

  if (!mission) {
    return (
      <div>
        <PageHeader title="Chỉnh sửa nhiệm vụ" />
        <ErrorBox message={error || 'Không tìm thấy nhiệm vụ'} />
      </div>
    )
  }

  if (mission.status !== 'draft' && mission.status !== 'planned') {
    return (
      <div>
        <PageHeader title="Chỉnh sửa nhiệm vụ" />
        <ErrorBox message={error || 'Chỉ có thể chỉnh sửa nhiệm vụ ở trạng thái Bản nháp (DRAFT) hoặc Đã lên lịch (PLANNED).'} />
        <Button onClick={() => navigate(`/missions/${id}`)}>
          Quay lại trang theo dõi
        </Button>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Chỉnh sửa nhiệm vụ"
        description="Cập nhật tên, ghi chú và thời gian dự kiến của nhiệm vụ."
      />

      <ErrorBox message={error} />

      <Card>
        <form onSubmit={onSubmit} className="space-y-4">
          <Input
            label="Tên nhiệm vụ"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={150}
            required
          />

          <Input
            label="Thời gian dự kiến"
            type="datetime-local"
            value={plannedAt}
            onChange={(e) => setPlannedAt(e.target.value)}
            required
          />

          <Textarea
            label="Ghi chú vận hành"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={5}
          />

          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>

            <Button
              variant="outline"
              onClick={() => navigate(`/missions/${id}`)}
              disabled={saving}
            >
              Hủy
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
