import { useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { missionApi } from '../../api'
import { usePollingResource } from '../../hooks/usePollingResource'
import type { Mission } from '../../types'
import { Button, Card, Empty, ErrorBox, PageHeader, Table, missionBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'

export function MissionsPage() {
  const nameCache = useRef({
    names: new Map<string, Pick<Mission, 'farmName' | 'uavName' | 'gatewayName'>>(),
    loadedAt: 0,
  })
  const loader = useCallback(async (signal: AbortSignal) => {
    // Refresh display names at most once a minute, not on every polling cycle.
    const includeNames = !nameCache.current.loadedAt || Date.now() - nameCache.current.loadedAt >= 60000
    const rows = await missionApi.list(signal, includeNames)
    signal.throwIfAborted()
    if (includeNames) {
      for (const row of rows) {
        const previous = nameCache.current.names.get(row.id)
        nameCache.current.names.set(row.id, {
          farmName: row.farmName ?? previous?.farmName,
          uavName: row.uavName ?? previous?.uavName,
          gatewayName: row.gatewayName ?? previous?.gatewayName,
        })
      }
      nameCache.current.loadedAt = Date.now()
    }
    return rows.map(row => ({ ...row, ...nameCache.current.names.get(row.id) }))
  }, [])
  const { data, error, loading } = usePollingResource('mission-list', loader, 5000)
  const items = data ?? []

  return (
    <div>
      <PageHeader
        title="Quản lý nhiệm vụ"
        description="Lập kế hoạch và theo dõi các nhiệm vụ thu thập dữ liệu. Nền tảng này không điều khiển chuyến bay."
        actions={<Link to="/missions/new"><Button>Tạo nhiệm vụ</Button></Link>}
      />
      <ErrorBox message={error ? `${error} Danh sách có thể chưa được cập nhật; đang giữ dữ liệu tải thành công gần nhất (nếu có).` : ''} />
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
