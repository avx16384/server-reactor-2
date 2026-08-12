/** @jsxImportSource server-reactor */
/**
 * ResultTable — pure HTML table benchmark for core framework.
 * No client JavaScript, no __rc() calls, no sidecar.
 * Sorting and pagination use normal HTTP links.
 */

import {
  useRequest, useMemo, $static, memo,
  type WriterNode,
} from 'server-reactor'
import { HtmlPage } from 'server-reactor-stdlib'
import { GRID_COLUMN_LABELS, GRID_COLUMNS, GRID_ROWS, type GridRow } from '../shared.js'

export const GridCSS = $static('grid-css', () => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}.toolbar .info{color:#666;font-size:.85rem}.toolbar .info strong{color:#1a1a2e}.container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0}th a{color:#555;text-decoration:none}th a:hover{text-decoration:underline}td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap}tr:hover{background:#f0f4ff}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}.summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}.summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}.summary .card .lbl{color:#888;font-size:.75rem}.table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}.pagination{display:flex;gap:.5rem;justify-content:center;padding:1rem 0}.pagination a,.pagination span{padding:4px 10px;border:1px solid #ddd;border-radius:4px;text-decoration:none;color:#333}.pagination span{background:#1a1a2e;color:#fff;border-color:#1a1a2e}`}</style>)

export const GridHeader = $static('grid-header', () => <div class="header"><h1>Employee ResultTable</h1><div>HR Dashboard</div></div>)

export const SummaryCard = memo(({ value, label }: { value: string; label: string }) => (
  <div class="card"><div class="val">{value}</div><div class="lbl">{label}</div></div>
))

const PAGE_SIZE = 50

export function ResultTablePage(): WriterNode {
  const req = useRequest()

  // Sorting via query params (HTTP links, not __rc)
  const sortKey = (req.query.sort as string) || 'id'
  const sortDir = (req.query.dir as string) || 'asc'
  const page = Math.max(1, parseInt(req.query.page as string) || 1)

  // Sort data
  const sorted = useMemo(() => {
    const rows = [...GRID_ROWS]
    if (!sortKey) return rows
    rows.sort((a, b) => {
      const va = a[sortKey as keyof GridRow] ?? ''
      const vb = b[sortKey as keyof GridRow] ?? ''
      let cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return sortDir === 'desc' ? -cmp : cmp
    })
    return rows
  }, [sortKey, sortDir])

  // Paginate
  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * PAGE_SIZE
  const pageData = sorted.slice(start, start + PAGE_SIZE)

  // Summary
  const summary = useMemo(() => {
    let active = 0, inactive = 0, suspended = 0, totalScore = 0, totalRevenue = 0
    for (const row of GRID_ROWS) {
      if (row.status === 'active') active++
      else if (row.status === 'inactive') inactive++
      else if (row.status === 'suspended') suspended++
      totalScore += row.score
      totalRevenue += row.revenue
    }
    return {
      activeCount: active,
      inactiveCount: inactive,
      suspendedCount: suspended,
      avgScore: (totalScore / GRID_ROWS.length).toFixed(1),
      totalRevenue: '$' + (totalRevenue / 1000000).toFixed(1) + 'M',
    }
  }, [])

  // Build sort link
  const sortLink = (col: string) => {
    const nextDir = sortKey === col && sortDir === 'asc' ? 'desc' : 'asc'
    const params = new URLSearchParams()
    params.set('sort', col)
    params.set('dir', nextDir)
    if (safePage > 1) params.set('page', String(safePage))
    return `?${params.toString()}`
  }

  // Build page link
  const pageLink = (p: number) => {
    const params = new URLSearchParams()
    if (sortKey) params.set('sort', sortKey)
    if (sortDir) params.set('dir', sortDir)
    params.set('page', String(p))
    return `?${params.toString()}`
  }

  const colHeaders = GRID_COLUMNS.map(c => {
    const indicator = sortKey === c ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''
    return <th><a href={sortLink(c)}>{GRID_COLUMN_LABELS[c]}{indicator}</a></th>
  })

  const rowTree = pageData.map(row => {
    const badgeClass = row.status === 'active' ? 'badge-active' : row.status === 'suspended' ? 'badge-suspended' : 'badge-inactive'
    return (
      <tr>
        <td>{row.id}</td>
        <td>{row.name}</td>
        <td>{row.email}</td>
        <td>{row.department}</td>
        <td>{row.role}</td>
        <td><span class={`badge ${badgeClass}`}>{row.status}</span></td>
        <td>{row.score}</td>
        <td>${row.revenue.toLocaleString()}</td>
        <td>{row.lastActive}</td>
        <td>{row.region}</td>
      </tr>
    )
  })

  // Pagination links
  const paginationLinks: WriterNode[] = []
  if (safePage > 1) paginationLinks.push(<a href={pageLink(safePage - 1)}>« Prev</a>)
  for (let p = 1; p <= totalPages; p++) {
    if (p === safePage) {
      paginationLinks.push(<span>{p}</span>)
    } else if (p === 1 || p === totalPages || Math.abs(p - safePage) <= 2) {
      paginationLinks.push(<a href={pageLink(p)}>{p}</a>)
    } else if (paginationLinks[paginationLinks.length - 1] !== '...') {
      paginationLinks.push('...')
    }
  }
  if (safePage < totalPages) paginationLinks.push(<a href={pageLink(safePage + 1)}>Next »</a>)

  return (
    <HtmlPage title="ResultTable — Employee Dashboard">
      {GridCSS}
      {GridHeader}
      <div class="toolbar">
        <div class="info">Showing <strong>{pageData.length}</strong> of <strong>{total}</strong> employees · Page <strong>{safePage}</strong> / <strong>{totalPages}</strong></div>
      </div>
      <div class="container">
        <div class="summary">
          <SummaryCard value={`${summary.activeCount}`} label="Active" />
          <SummaryCard value={`${summary.inactiveCount}`} label="Inactive" />
          <SummaryCard value={`${summary.suspendedCount}`} label="Suspended" />
          <SummaryCard value={summary.avgScore} label="Avg Score" />
          <SummaryCard value={summary.totalRevenue} label="Total Revenue" />
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr>{colHeaders}</tr></thead>
            <tbody>{rowTree}</tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div class="pagination">
            {paginationLinks}
          </div>
        )}
      </div>
    </HtmlPage>
  )
}
