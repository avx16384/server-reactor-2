/**
 * Simple DataGrid model — server-side sorting, filtering, and pagination
 * via query params. No client-side JavaScript.
 *
 * This is the core/light-client version. The streaming-ui package has a
 * more complex model with useClientFunction, selection, and patch merge.
 */

import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { ColumnDef } from './types.js'

export interface SimpleDataGridModelOptions<T = any> {
  columns: ColumnDef<T>[]
  data: T[]
  pageSize?: number
  rowKey?: string
  queryKey?: string
}

export function useSimpleDataGridModel<T = any>(options: SimpleDataGridModelOptions<T>) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const ns = options.queryKey || ''
  const p = (suffix: string) => ns ? `${ns}_${suffix}` : suffix

  // ── Read query params ──
  const sortKey = (query[p('sort')] as string) || ''
  const sortDir = (query[p('dir')] as string) === 'desc' ? 'desc' : 'asc'
  const pageRaw = Number.parseInt(query[p('page')] as string, 10)
  const pageNum = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const pageSizeRaw = Number.parseInt(query[p('size')] as string, 10)
  const pageSize = Number.isFinite(pageSizeRaw) && pageSizeRaw > 0
    ? pageSizeRaw
    : (options.pageSize ?? 10)
  const rowKey = options.rowKey || 'id'

  // ── Read filter values ──
  const filters: Record<string, string> = {}
  for (const col of options.columns) {
    if (!col.filterable) continue
    const fv = query[p(`filter_${col.key}`)] as string
    if (fv !== undefined && fv !== '') filters[col.key] = fv
  }

  // ── Apply filtering ──
  let filtered = options.data
  if (Object.keys(filters).length > 0) {
    filtered = filtered.filter((row) => {
      for (const [key, val] of Object.entries(filters)) {
        const cellVal = String((row as any)[key] ?? '')
        if (!cellVal.toLowerCase().includes(val.toLowerCase())) return false
      }
      return true
    })
  }

  // ── Apply sorting ──
  let sorted = filtered
  if (sortKey) {
    const col = options.columns.find((c) => c.key === sortKey)
    if (col) {
      const dir = sortDir === 'desc' ? -1 : 1
      sorted = [...filtered].sort((a, b) => {
        const av = (a as any)[sortKey]
        const bv = (b as any)[sortKey]
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
        return String(av).localeCompare(String(bv)) * dir
      })
    }
  }

  // ── Apply pagination ──
  const totalRows = sorted.length
  const totalPages = Math.max(Math.ceil(totalRows / pageSize), 1)
  const currentPage = Math.min(pageNum, totalPages)
  const startIdx = (currentPage - 1) * pageSize
  const endIdx = Math.min(startIdx + pageSize, totalRows)
  const pageRows = sorted.slice(startIdx, endIdx)

  // ── Query patch helpers ──
  function setSort(key: string): void {
    let newDir: 'asc' | 'desc' = 'asc'
    if (sortKey === key && sortDir === 'asc') newDir = 'desc'
    const patch: Record<string, string> = { [p('sort')]: key, [p('dir')]: newDir, [p('page')]: '1' }
    patchQuery(patch)
  }

  function setPage(page: number): void {
    patchQuery({ [p('page')]: String(page) })
  }

  function setPageSize(size: number): void {
    patchQuery({ [p('size')]: String(size), [p('page')]: '1' })
  }

  function setFilter(key: string, value: string): void {
    const patch: Record<string, string | null> = { [p('page')]: '1' }
    if (value) patch[p(`filter_${key}`)] = value
    else patch[p(`filter_${key}`)] = null
    patchQuery(patch)
  }

  function resetFilters(): void {
    const patch: Record<string, string | null> = {}
    for (const col of options.columns) {
      if (col.filterable) patch[p(`filter_${col.key}`)] = null
    }
    patch[p('page')] = '1'
    patchQuery(patch)
  }

  return {
    columns: options.columns,
    rowKey,
    sortKey,
    sortDir,
    currentPage,
    pageSize,
    totalPages,
    totalRows,
    startIdx,
    endIdx,
    pageRows,
    filters,
    setSort,
    setPage,
    setPageSize,
    setFilter,
    resetFilters,
  }
}

export type SimpleDataGridModel = ReturnType<typeof useSimpleDataGridModel>
