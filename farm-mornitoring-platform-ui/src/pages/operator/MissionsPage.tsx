import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import type { Mission } from '../../types'
import { Button, Card, Empty, ErrorBox, PageHeader, Table, missionBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'

export function MissionsPage() {
  const [items, setItems] = useState<Mission[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchMissions = async () => {
      try {
        setLoading(true)
        setError('')

        const data = await missionApi.list()
        setItems(data)
      } catch (e) {
        setError(getErrorMessage(e))
      } finally {
        setLoading(false)
      }
    }

    fetchMissions()
  }, [])

  return (
    <div>
      <PageHeader
        title="Quản lý nhiệm vụ"
        description="Lập kế hoạch và theo dõi các nhiệm vụ thu thập dữ liệu. Nền tảng này không điều khiển chuyến bay."
        actions={<Link to="/missions/new"><Button>Tạo nhiệm vụ</Button></Link>}
      />
      <ErrorBox message={error} />
      <Card>
        {loading ? (
          <p className="p-4 text-gray-500">Đang tải nhiệm vụ...</p>
        ) : items.length === 0 ? (
          <Empty text="Không tìm thấy nhiệm vụ." />
        ) : (
          <Table headers={['Tên', 'Trang trại', 'UAV', 'Trạng thái', 'Thời gian', 'Thao tác']}>
            {items.map((m) => (
              <tr key={m.id}>
                <td className="px-3 py-2">{m.name}</td>
                <td className="px-3 py-2">{m.farmName || m.farmId || '—'}</td>
                <td className="px-3 py-2">{m.uavName || m.uavId || '—'}</td>
                <td className="px-3 py-2">{missionBadge(m.status)}</td>
                <td className="px-3 py-2">{formatDate(m.scheduledAt)}</td>
                <td className="px-3 py-2 space-x-3">
                  <Link className="text-brand" to={`/missions/${m.id}`}>
                    Theo dõi
                  </Link>

                  {(m.status === 'draft' || m.status === 'planned') && (
                    <Link className="text-brand" to={`/missions/${m.id}/edit`}>
                      Chỉnh sửa
                    </Link>
                  )}

                  <Link className="text-brand" to={`/missions/${m.id}/results`}>
                    Kết quả
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
