import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import type { MissionResult } from '../../types'
import { Badge, Card, Empty, ErrorBox, PageHeader, Table } from '../../components/Ui'
import { formatDate } from '../../helpers'

export function MissionResultsPage() {
  const { id } = useParams()
  const [items, setItems] = useState<MissionResult[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    missionApi.results(id).then(setItems).catch((e) => setError(getErrorMessage(e)))
  }, [id])

  const ok = items.filter((i) => i.success).length
  const fail = items.length - ok

  return (
    <div>
      <PageHeader title="Kết quả nhiệm vụ" description={`Thành công: ${ok} · Thất bại: ${fail}`} />
      <ErrorBox message={error} />
      <Card>
        {items.length === 0 ? <Empty text="Chưa có kết quả thu thập dữ liệu." /> : (
          <Table headers={['Nút cảm biến', 'Kết quả', 'Thông tin', 'Thời gian']}>
            {items.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{r.sensorCode || r.sensorNodeId}</td>
                <td className="px-3 py-2">{r.success ? <Badge color="green">Thành công</Badge> : <Badge color="red">Thất bại</Badge>}</td>
                <td className="px-3 py-2">
                  {r.message || r.errorCode || (r.success ? `Đã thu thập dữ liệu${r.recordsCount != null ? ` (${r.recordsCount} bản ghi)` : ''}` : 'Thu thập dữ liệu thất bại')}
                </td>
                <td className="px-3 py-2">{formatDate(r.collectedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
