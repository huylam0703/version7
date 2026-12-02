import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getErrorMessage, missionApi, sensorApi } from '../../api'
import type { Mission, MissionResult } from '../../types'
import { MissionReadingsPanel } from '../../components/MissionReadingsPanel'
import { usePollingResource } from '../../hooks/usePollingResource'
import { Badge, Card, Empty, ErrorBox, PageHeader, Table } from '../../components/Ui'
import { formatDate } from '../../helpers'

const resultDisplay = {
  SUCCESS: { label: 'Thành công', color: 'green' },
  FAILED: { label: 'Thất bại', color: 'red' },
  PENDING: { label: 'Chờ thu thập', color: 'yellow' },
  UNKNOWN: { label: 'Không xác định', color: 'gray' },
} as const

function resultMessage(item: MissionResult) {
  switch (item.result) {
    case 'SUCCESS':
      return item.message || `Đã thu thập dữ liệu${item.recordsCount != null ? ` (${item.recordsCount} bản ghi)` : ''}`
    case 'FAILED':
      return item.message || item.errorCode || 'Thu thập dữ liệu thất bại'
    case 'PENDING':
      return 'Đang chờ thu thập dữ liệu'
    case 'UNKNOWN':
      return 'Chưa xác định được kết quả thu thập dữ liệu'
  }
}

export function MissionResultsPage() {
  const { id } = useParams()
  const [missionSnapshot, setMissionSnapshot] = useState<Mission | null>(null)
  const mission = missionSnapshot?.id === id ? missionSnapshot : null
  const nodeLoader = useCallback((signal: AbortSignal) => mission?.farmId
    ? sensorApi.list({ farmId: mission.farmId }, signal) : Promise.resolve([]), [mission?.farmId])
  const nodeResource = usePollingResource(JSON.stringify([id, mission?.farmId]), nodeLoader, 0)
  const nodes = nodeResource.data ?? []
  const nodeNames = new Map(nodes.flatMap(node => [[node.id, node.name], [node.code, node.name]]))
  const [snapshot, setSnapshot] = useState<{
    missionId?: string
    items: MissionResult[]
    error: string
    loaded: boolean
  }>({ items: [], error: '', loaded: false })
  const items = snapshot.missionId === id ? snapshot.items : []
  const error = snapshot.missionId === id ? snapshot.error : ''
  const loaded = snapshot.missionId === id && snapshot.loaded

  useEffect(() => {
    if (!id) return
    let disposed = false
    let timer: number | undefined
    const controller = new AbortController()
    const terminalStatuses = ['completed', 'partial', 'failed', 'cancelled']

    const refresh = async () => {
      let finished = false
      let resource = 'Thông tin nhiệm vụ'
      try {
        const mission = await missionApi.get(id, controller.signal)
        if (disposed) return
        setMissionSnapshot(mission)
        // Read results after detail, including a successful final read for terminal missions.
        resource = 'Kết quả nhiệm vụ'
        const results = await missionApi.results(id, controller.signal)
        if (disposed) return
        setSnapshot({
          missionId: id,
          items: [...new Map(results.map(item => [item.id, item])).values()],
          error: '',
          loaded: true,
        })
        finished = terminalStatuses.includes(mission.status)
      } catch (cause) {
        if (disposed) return
        setSnapshot(current => ({
          missionId: id,
          items: current.missionId === id ? current.items : [],
          error: `${resource}: ${getErrorMessage(cause)}`,
          loaded: current.missionId === id && current.loaded,
        }))
      } finally {
        // Schedule only after both requests settle; failed final reads are retried.
        if (!disposed && !finished) timer = window.setTimeout(() => { void refresh() }, 3000)
      }
    }

    void refresh()
    return () => {
      disposed = true
      controller.abort()
      if (timer) window.clearTimeout(timer)
    }
  }, [id])

  const ok = items.filter((i) => i.result === 'SUCCESS').length
  const fail = items.filter((i) => i.result === 'FAILED').length
  const pending = items.filter((i) => i.result === 'PENDING').length
  const unknown = items.filter((i) => i.result === 'UNKNOWN').length

  return (
    <div>
      <PageHeader title="Kết quả nhiệm vụ" description={`Tổng số Node: ${items.length} · Thành công: ${ok} · Thất bại: ${fail} · Chờ thu thập: ${pending} · Không xác định: ${unknown}`} />
      {id && <Link className="mb-4 inline-block text-brand" to={`/alerts?missionId=${encodeURIComponent(id)}`}>Xem cảnh báo của Mission (có thể xuất hiện sau khi Mission kết thúc)</Link>}
      <ErrorBox message={error ? `${error}${loaded ? ' Đang hiển thị dữ liệu tải thành công gần nhất.' : ''}` : ''} />
      <Card>
        {items.length === 0 ? <Empty text={error ? 'Không tải được dữ liệu nhiệm vụ hoặc kết quả.' : !loaded ? 'Đang tải kết quả nhiệm vụ…' : 'Chưa có kết quả thu thập dữ liệu.'} /> : (
          <Table headers={['Nút cảm biến', 'Kết quả', 'Thông tin', 'Thời gian']}>
            {items.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2">{(r.sensorNodeId && nodeNames.get(r.sensorNodeId)) || r.sensorCode || r.sensorNodeId}</td>
                <td className="px-3 py-2"><Badge color={resultDisplay[r.result].color}>{resultDisplay[r.result].label}</Badge></td>
                <td className="px-3 py-2">
                  {resultMessage(r)}
                </td>
                <td className="px-3 py-2">{formatDate(r.collectedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {nodeResource.error && <ErrorBox message={`Không tải được tên Sensor Node: ${nodeResource.error}`} />}
      {mission && <MissionReadingsPanel key={mission.id} mission={mission} results={items} nodes={nodes} />}
    </div>
  )
}
