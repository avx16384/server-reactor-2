import { useRequest, useMemo, type WriterNode } from 'server-reactor'
import type { ColumnDef, DataGridProps } from './types.js'

export function DataGrid<T = any>(props: DataGridProps<T>): WriterNode {
  const req = useRequest()
  const queryKey = props.queryKey || props.title || 'grid'
  const sortParam = `${queryKey}_sort`
  const dirParam = `${queryKey}_dir`
  const pageParam = `${queryKey}_page`

  const sortKey = (req.query[sortParam] as string) || ''
  const sortDir = (req.query[dirParam] as string) || 'asc'
  const page = Math.max(1, parseInt(req.query[pageParam] as string) || 1)
  const pageSize = props.pageSize || 10

  // Sort
  const sorted = useMemo(() => {
    if (!sortKey) return props.data
    const col = props.columns.find(c => c.key === sortKey && c.sortable)
    if (!col) return props.data
    return [...props.data].sort((a, b) => {
      const va = (a as any)[sortKey] ?? ''
      const vb = (b as any)[sortKey] ?? ''
      let cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return sortDir === 'desc' ? -cmp : cmp
    })
  }, [props.data, sortKey, sortDir])

  // Paginate
  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const pageData = sorted.slice(start, start + pageSize)

  // Build query string helper
  const qs = (params: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v))
    }
    const s = sp.toString()
    return s ? `?${s}` : '?'
  }

  const headerCells = props.columns.map(col => {
    const isSorted = sortKey === col.key
    const nextDir = isSorted && sortDir === 'asc' ? 'desc' : 'asc'
    const indicator = isSorted ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''

    if (col.sortable) {
      return (
        <th style={col.width ? { width: col.width } : undefined} align={col.align}>
          <a href={qs({ [sortParam]: col.key, [dirParam]: nextDir, [pageParam]: 1 })}>
            {col.label}{indicator}
          </a>
        </th>
      )
    }
    return <th style={col.width ? { width: col.width } : undefined} align={col.align}>{col.label}</th>
  })

  const bodyRows = pageData.length === 0
    ? <tr><td colspan={props.columns.length}>{props.emptyMessage || 'No data'}</td></tr>
    : pageData.map((row, i) => (
      <tr class={props.striped && i % 2 === 1 ? 'alt' : undefined}>
        {props.columns.map(col => {
          const value = (row as any)[col.key]
          const content = col.render ? col.render(value, row) : String(value ?? '')
          return <td align={col.align}>{content}</td>
        })}
      </tr>
    ))

  // Pagination links
  const pageLinks: (WriterNode | string)[] = []
  for (let p = 1; p <= totalPages; p++) {
    if (p === safePage) {
      pageLinks.push(<span>{p}</span>)
    } else {
      pageLinks.push(<a href={qs({ [sortParam]: sortKey, [dirParam]: sortDir, [pageParam]: p })}>{p}</a>)
    }
    if (p < totalPages) pageLinks.push(' ')
  }

  return (
    <div class={`coreui-grid ${props.className || ''}`}>
      {props.title && <h2>{props.title}</h2>}
      <table class={props.bordered ? 'bordered' : ''}>
        <thead><tr>{headerCells}</tr></thead>
        <tbody>{bodyRows}</tbody>
      </table>
      {totalPages > 1 && (
        <div class="coreui-pagination">
          {safePage > 1 && <a href={qs({ [sortParam]: sortKey, [dirParam]: sortDir, [pageParam]: safePage - 1 })}>« Prev</a>}
          {pageLinks}
          {safePage < totalPages && <a href={qs({ [sortParam]: sortKey, [dirParam]: sortDir, [pageParam]: safePage + 1 })}>Next »</a>}
        </div>
      )}
      <div class="coreui-info">{total} rows, showing {start + 1}-{Math.min(start + pageSize, total)}</div>
    </div>
  )
}
