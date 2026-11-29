import { useEffect, useState } from 'react'
import { getErrorMessage, reportApi } from '../../api'
import type { ReportSummary } from '../../types'
import { Card, ErrorBox, Input, PageHeader, StatCard } from '../../components/Ui'

export function ReportsPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<ReportSummary>({})
  const [error, setError] = useState('')

  useEffect(() => {
    reportApi.summary({ from: from || undefined, to: to || undefined })
      .then(setData)
      .catch((e) => setError(getErrorMessage(e)))
  }, [from, to])

  return (
    <div>
      <PageHeader title="Báo cáo" description="Tổng hợp số lượng trang trại, dữ liệu đo, cảnh báo và nhiệm vụ." />
      <ErrorBox message={error} />
      <div className="mb-4 flex max-w-md gap-2">
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Trang trại" value={data.farmCount ?? '—'} />
        <StatCard label="Phân khu" value={data.zoneCount ?? '—'} />
        <StatCard label="Dữ liệu đo" value={data.readingCount ?? '—'} />
        <StatCard label="Cảnh báo" value={data.alertCount ?? '—'} />
        <StatCard label="Nhiệm vụ" value={data.missionCount ?? '—'} />
      </div>
      <Card className="mt-4">
        <p className="text-sm text-gray-500">
          Trang này hiển thị số liệu tổng hợp của hệ thống. Tính năng phân tích cây trồng bằng hình ảnh hoặc AI nằm ngoài phạm vi của báo cáo.
        </p>
      </Card>
    </div>
  )
}
