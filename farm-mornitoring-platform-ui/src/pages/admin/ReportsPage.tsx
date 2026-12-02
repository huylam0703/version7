import { useEffect, useState } from 'react'
import { getErrorMessage, reportApi } from '../../api'
import type { ReportSummary } from '../../types'
import { Card, ErrorBox, PageHeader, StatCard } from '../../components/Ui'

export function ReportsPage() {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<ReportSummary>({})
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    reportApi.summary(controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result.data); setError(result.errors.join(' ')) } })
      .catch((e) => { if (!controller.signal.aborted) setError(getErrorMessage(e)) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  return (
    <div>
      <PageHeader title="Báo cáo" description="Tổng hợp số lượng trang trại, dữ liệu đo, cảnh báo và nhiệm vụ." />
      <ErrorBox message={error} />
      {loading && <p className="mb-4 text-sm text-muted">Đang tải báo cáo…</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Trang trại" value={data.farmCount ?? '—'} />
        <StatCard label="Phân khu" value={data.zoneCount ?? '—'} />
        <StatCard label="Dữ liệu đo" value={data.readingCount ?? '—'} />
        <StatCard label="Cảnh báo" value={data.alertCount ?? '—'} />
        <StatCard label="Nhiệm vụ" value={data.missionCount ?? '—'} />
      </div>
      <Card className="mt-4">
        <p className="text-sm text-gray-500">
          Số liệu toàn hệ thống từ API tại thời điểm tải trang. Bộ lọc ngày được bỏ vì các API thống kê hiện tại chưa hỗ trợ cùng một khoảng thời gian cho tất cả chỉ số.
        </p>
      </Card>
    </div>
  )
}
