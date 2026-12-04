import { useCallback, useState } from 'react'
import { missionApi } from '../api/operator/missionApi'
import { isMissingMissionProgress } from '../api/operator/missionErrors'
import { readingApi } from '../api/sensor-data/readingApi'
import { usePollingResource } from '../hooks/usePollingResource'
import type { Mission, MissionResult, SensorNode } from '../types'
import { Button, Card, Empty, ErrorBox, Input, Select, Table } from './Ui'
import { formatDate, readingScaleLabel, readingQualityClass } from '../helpers'

export function MissionReadingsPanel({ mission, results, nodes }: {
  mission: Mission; results: MissionResult[]; nodes: SensorNode[]
}) {
  const [nodeId, setNodeId] = useState('')
  const [sensorDraft, setSensorDraft] = useState('')
  const [sensorType, setSensorType] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 20
  const loader = useCallback(async (signal: AbortSignal) => {
    let executionId = mission.executionId
    if (!executionId) {
      try {
        const progress = await missionApi.progress(mission.id, signal)
        if (progress.missionId !== mission.id) throw new Error('Mission progress scope mismatch')
        executionId = progress.executionId || undefined
      } catch (cause) {
        // Only the documented "no Execution" response permits mission-wide fallback.
        // Network/auth failures must not silently broaden the query.
        if (!isMissingMissionProgress(cause)) throw cause
      }
    }
    signal.throwIfAborted()
    const readings = await readingApi.forMission({
      missionId: mission.id, executionId, nodeId: nodeId || undefined,
      sensorType: sensorType || undefined, page, pageSize,
    }, signal)
    return { readings, executionId }
  }, [mission.id, mission.executionId, nodeId, sensorType, page])
  const key = JSON.stringify([mission.id, mission.executionId, nodeId, sensorType, page])
  const active = ['running', 'inProgress'].includes(mission.status)
  const resource = usePollingResource(key, loader, active ? 5000 : 0)
  const data = resource.data
  const names = new Map(nodes.flatMap(node => [[node.id, node.name], [node.code, node.name]]))
  const nodeIds = [...new Set([
    ...(mission.sensorNodeIds ?? []), ...results.flatMap(result => result.sensorNodeId ? [result.sensorNodeId] : []),
    ...(data?.readings.items.map(row => row.nodeId) ?? []),
  ])]
  const expectedRows = results.filter(result => !nodeId || result.sensorNodeId === nodeId)
  const reportedCount = expectedRows.some(result => result.recordsCount != null)
    ? expectedRows.reduce((sum, result) => sum + (result.recordsCount ?? 0), 0) : undefined
  const totalPages = data ? Math.max(1, Math.ceil(data.readings.total / pageSize)) : 1

  return <Card className="mt-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Dữ liệu cảm biến thu thập</h2>
      <Button variant="outline" onClick={() => void resource.refresh()}>Tải lại dữ liệu</Button>
    </div>
    <p className="text-sm text-gray-500">
      {data ? data.executionId
        ? `Phạm vi: Mission hiện tại, lượt thực thi ${data.executionId}.`
        : 'Phạm vi: toàn bộ Mission hiện tại; chưa có executionId để giới hạn lượt thực thi.'
        : resource.error ? 'Chưa xác định được lượt thực thi hoặc chưa tải được bản đo.' : 'Đang xác định lượt thực thi của Mission.'}
      {active ? ' Tự cập nhật mỗi 5 giây sau khi yêu cầu trước hoàn tất.' : ' Có thể tải lại nếu dữ liệu được đồng bộ chậm.'}
    </p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
      event.preventDefault(); setSensorType(sensorDraft.trim()); setPage(1)
    }}>
      <Select label="Sensor Node" value={nodeId} onChange={event => { setNodeId(event.target.value); setPage(1) }}>
        <option value="">Tất cả Node của Mission</option>
        {nodeIds.map(id => <option key={id} value={id}>{names.get(id) || id}</option>)}
      </Select>
      <Input label="Loại cảm biến (mã)" placeholder="Tất cả; ví dụ AIR_TEMP" value={sensorDraft} onChange={event => setSensorDraft(event.target.value)} />
      <Button type="submit" variant="outline">Lọc</Button>
    </form>
    <ErrorBox message={resource.error ? `${resource.error} Dữ liệu cảm biến có thể chưa được cập nhật.${data ? ' Đang giữ trang dữ liệu tải thành công gần nhất.' : ''}` : ''} />
    {resource.loading && <Empty text="Đang tải bản đo cảm biến…" />}
    {data && <>
      <p className="text-sm">Sensor Data: {data.readings.total} bản đo theo bộ lọc hiện tại.
        {reportedCount != null && !sensorType ? ` Mission báo recordsCount: ${reportedCount}.` : ''}</p>
      <p className="text-xs text-gray-500">recordsCount là số bản đo được báo khi thu thập; không phải số hàng của trang này. Đồng bộ chậm, bản đo trùng hoặc dữ liệu không hợp lệ có thể làm số lượng khác nhau. Bảng bao gồm cả VALID và INVALID nếu backend trả về.</p>
      {!sensorType && reportedCount != null && reportedCount !== data.readings.total &&
        <p className="text-sm text-amber-700">Số bản đo hiện có khác recordsCount. Bạn có thể tải lại để kiểm tra dữ liệu đồng bộ bổ sung.</p>}
      {data.readings.items.length === 0
        ? <Empty text={['draft', 'planned'].includes(mission.status) && !data.executionId
          ? 'Mission chưa thực thi, chưa có dữ liệu thu thập.'
          : 'Chưa có bản đo phù hợp. Dữ liệu có thể chưa được đồng bộ; hãy thử tải lại.'} />
        : <Table headers={['Sensor Node', 'Loại cảm biến', 'Giá trị đo', 'Đơn vị', 'Thời gian đo', 'Chất lượng']}>
          {data.readings.items.map(row => <tr key={row.id}>
            <td className="px-3 py-2">{names.get(row.nodeId) || row.nodeId}</td>
            <td className="px-3 py-2">{row.sensorType || '—'}</td>
            <td className="px-3 py-2">{typeof row.sensorValue === 'number' && Number.isFinite(row.sensorValue) ? row.sensorValue : '—'}</td>
            <td className="px-3 py-2">{readingScaleLabel({ unit: row.unit ?? undefined, valueKind: row.valueKind ?? undefined, adcResolutionBits: row.adcResolutionBits ?? undefined })}</td>
            <td className="px-3 py-2">{formatDate(row.measuredAt)}</td>
            <td className="px-3 py-2"><span className={readingQualityClass(row.validationStatus)} title="Đánh giá theo ngưỡng cảnh báo hiện tại; chưa xác định nếu chưa có ngưỡng phù hợp.">{row.validationStatus === 'VALID' || row.validationStatus === 'INVALID' ? row.validationStatus : 'Chưa xác định'}</span></td>
          </tr>)}
        </Table>}
      <div className="flex items-center gap-3">
        <Button variant="outline" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Trang trước</Button>
        <span className="text-sm">Trang {data.readings.page}/{totalPages} · {data.readings.total} bản đo</span>
        <Button variant="outline" disabled={page >= totalPages} onClick={() => setPage(current => current + 1)}>Trang sau</Button>
      </div>
    </>}
  </Card>
}
