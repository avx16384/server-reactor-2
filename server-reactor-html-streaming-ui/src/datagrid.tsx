/**
 * DataGrid — sortable, filterable, paginated, inline-editable table.
 *
 * Uses framework sidecar mechanisms (useAction, useClientFunction,
 * useServerFunction) for all mutations — NO form POST.
 * Read-only grid navigation can run inside a Partial island; mutations and
 * island query changes use server sidecar actions, not normal page reloads.
 */

import {
  useEventHandler,
  useParameterizedEventHandler,
  useIsland,
  useMemo,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial } from 'server-reactor-stdlib'
import type { ColumnDef, DataGridProps, DataGridSelectionMode } from './datagrid-types.js'
import { Ribbon } from 'server-reactor-html-stdui'
import { useRibbonModel } from 'server-reactor-html-stdui'
import {
  DataGridSelectionBits,
  type DataGridPatch,
  createDataGridMouseTool,
  dataGridSelectionFlags,
  emitDataGridWire,
  useQueryDataGridModel,
} from './datagrid-model.js'

// Runtime globals injected by framework client script (useClientFunction/useServerFunction)
declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

/**
 * Interactive data grid — sortable, filterable, paginated, inline-editable.
 *
 * <DataGrid
 *   columns={columns}
 *   data={rows}
 *   pageSize={10}
 *   title="Users"
 *   onEdit={(key, field, value) => { ... }}
 *   onDelete={(key) => { ... }}
 *   onAdd={(row) => { ... })}
 *   selectable
 *   addable
 * />
 *
 * Sorting/filtering/pagination state is driven by query params via useSimpleRequest().
 * Mutations use useAction/useClientFunction+useServerFunction (sidecar mechanism).
 */
type DataGridBodyProps<T extends Record<string, any>> = DataGridProps<T> & { __partialPath: string }

export function DataGrid<T extends Record<string, any> = Record<string, any>>(props: DataGridProps<T>): WriterNode {
  const partialPath = props.islandPath || `/stdui/grid/${encodeURIComponent(props.queryKey || props.title || 'data')}`
  if (props.island === false) {
    return <DataGridBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <DataGridBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <DataGridBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

export function Table<T extends Record<string, any> = Record<string, any>>(props: DataGridProps<T>): WriterNode {
  return (
    <DataGrid
      preset="table"
      bordered
      striped={false}
      hover
      tableLayout="auto"
      {...props}
    />
  )
}

function DataGridBody<T extends Record<string, any> = Record<string, any>>(props: DataGridBodyProps<T>): WriterNode {
  const {
    columns,
    data,
    model: providedModel,
    preset = 'excel',
    pageSize = 10,
    pageSizeOptions,
    title,
    onEdit,
    onDelete,
    onAdd,
    editorMapping,
    selectable = false,
    selectionMode,
    selectionModes,
    selectionModeParam = 'selMode',
    rowNumbers = false,
    columnLetters = false,
    toolbar = false,
    quickFilter = false,
    quickFilterPlaceholder = 'Search all visible columns...',
    quickFilterColumns,
    columnOrdering = false,
    columnChooser = false,
    hideableColumns,
    defaultVisibleColumns,
    summaryRow = false,
    summaryScope = 'filtered',
    activeCell = false,
    activeCellParam = 'activeCell',
    onActiveCellChange,
    selectionParam = 'selected',
    onSelectionChange,
    onColumnSelectionChange,
    onCellSelectionChange,
    expandableRows = false,
    expandedParam = 'expanded',
    renderExpandedRow,
    onExpandedChange,
    addable = false,
    className,
    rowKey = 'id',
    queryKey,
    mouseToolParam = 'tool',
    emptyMessage = 'No data',
    density = 'normal',
    densityOptions,
    bordered = false,
    striped = false,
    hover = true,
    stickyHeader = false,
    maxHeight,
    tableLayout = 'auto',
    defaultColumnWidth,
    defaultRowHeight,
    defaultHeaderHeight,
    columnWidths,
    rowHeights,
    cellMerges,
    fixedLeftColumns = 0,
    fixedRightColumns = 0,
    fixedTopRows = 0,
    fixedBottomRows = 0,
    __partialPath: partialPath,
  } = props

  const defaultModel = useQueryDataGridModel(queryKey)
  const model = providedModel || defaultModel
  const query = model.query
  const paramName = (name: string) => model.paramName(name)
  const sortParam = paramName('sort')
  const dirParam = paramName('dir')
  const pageParam = paramName('page')
  const sizeParam = paramName('size')
  const densityParam = paramName('density')
  const columnsParam = paramName('cols')
  const columnOrderParam = paramName('order')
  const quickFilterParam = paramName('q')
  const activeCellQueryParam = paramName(activeCellParam)
  const selectedParam = paramName(selectionParam)
  const selectedColumnsParam = paramName(`${selectionParam}Cols`)
  const selectedCellsParam = paramName(`${selectionParam}Cells`)
  const selModeQueryParam = paramName(selectionModeParam)
  const expandedQueryParam = paramName(expandedParam)
  const mouseToolQueryParam = paramName(mouseToolParam)
  const filterParam = (key: string) => paramName(`filter_${key}`)
  const allColumnKeys = columns.map(col => col.key)
  const allColumnKeySet = new Set(allColumnKeys)
  const columnByKey = new Map(columns.map(col => [col.key, col]))
  // When selectionModes is provided, the active mode is query-backed (runtime switchable).
  // Otherwise, fall back to the static selectionMode prop.
  const querySelMode = selectionModes && selectionModes.length > 0
    ? (() => {
        const qv = String(query[selModeQueryParam] || '')
        return selectionModes.includes(qv as DataGridSelectionMode) ? (qv as DataGridSelectionMode) : selectionModes[0]
      })()
    : undefined
  const effectiveSelectionMode = querySelMode
    ? [querySelMode] as DataGridSelectionMode[]
    : selectionMode
  const selectionFlags = dataGridSelectionFlags(selectable, effectiveSelectionMode)
  const rowSelectionEnabled = (selectionFlags & DataGridSelectionBits.Row) !== 0
  const columnSelectionEnabled = (selectionFlags & DataGridSelectionBits.Column) !== 0
  const cellSelectionEnabled = (selectionFlags & DataGridSelectionBits.Cell) !== 0
  const mouseTool = model.mouseTool || createDataGridMouseTool({
    preset,
    rowSelectionEnabled,
    columnSelectionEnabled,
    cellSelectionEnabled,
  })
  const requestedMouseTool = String(query[mouseToolQueryParam] || '')
  const baseMouseTool = requestedMouseTool === 'normal' || preset === 'table'
    ? mouseTool.deactive()
    : mouseTool.active()
  const activeMouseTool = requestedMouseTool && requestedMouseTool !== baseMouseTool.kind && requestedMouseTool !== 'normal'
    ? { ...baseMouseTool, kind: requestedMouseTool as typeof baseMouseTool.kind }
    : baseMouseTool
  const parseEncodedList = (value: unknown) => model.parseEncodedList(value)
  const parseColumnList = (value: unknown) => model.parseColumnList(value, allColumnKeySet)
  const serializeEncodedList = (keys: string[]) => model.serializeEncodedList(keys)
  const serializeColumnList = (keys: string[]) => model.serializeColumnList(keys, columns.length)

  const defaultVisibleKeySet = new Set((defaultVisibleColumns || allColumnKeys).filter(key => allColumnKeySet.has(key)))
  const queryVisibleKeys = parseColumnList(query[columnsParam])
  const visibleKeySet = new Set(queryVisibleKeys.length > 0 ? queryVisibleKeys : allColumnKeys.filter(key => defaultVisibleKeySet.has(key)))
  if (visibleKeySet.size === 0 && allColumnKeys.length > 0) visibleKeySet.add(allColumnKeys[0])
  const queryOrderKeys = parseColumnList(query[columnOrderParam])
  const queryOrderKeySet = new Set(queryOrderKeys)
  const orderedColumnKeys = [
    ...queryOrderKeys,
    ...allColumnKeys.filter(key => !queryOrderKeySet.has(key)),
  ]
  const visibleColumns = orderedColumnKeys
    .map(key => columnByKey.get(key))
    .filter((col): col is typeof columns[number] => !!col && visibleKeySet.has(col.key))
  const hiddenColumnCount = columns.length - visibleColumns.length
  const hideableKeySet = new Set(
    hideableColumns === true
      ? columns.filter(col => !col.fixed).map(col => col.key)
      : Array.isArray(hideableColumns)
        ? hideableColumns.filter(key => allColumnKeySet.has(key))
        : columns.filter(col => !col.fixed).map(col => col.key)
  )
  const showColumnChooser = columnChooser && hideableKeySet.size > 0
  const quickFilterKeySet = new Set(
    quickFilterColumns === true
      ? allColumnKeys
      : Array.isArray(quickFilterColumns)
        ? quickFilterColumns.filter(key => allColumnKeySet.has(key))
        : visibleColumns.map(col => col.key)
  )
  const quickFilterValue = String(query[quickFilterParam] || '')
  // ── Sort state from query params ──
  const sortKey = (query[sortParam] as string) || ''
  const sortDir = (query[dirParam] as string) || 'asc'

  // ── Filter state from query params ──
  const filters: Record<string, string> = {}
  for (const col of visibleColumns) {
    const key = filterParam(col.key)
    if (col.filterable && query[key]) {
      filters[col.key] = query[key] as string
    }
  }

  const sizeChoices = Array.from(new Set([pageSize, ...(pageSizeOptions || [])]
    .map(value => Math.max(1, Number(value) || pageSize))))
    .sort((a, b) => a - b)
  const validDensities = new Set(['compact', 'normal', 'comfortable'])
  const densityChoices = Array.from(new Set([density, ...(densityOptions || [])]
    .filter(value => validDensities.has(value))))
  const requestedDensity = String(query[densityParam] || density)
  const effectiveDensity = validDensities.has(requestedDensity) && densityChoices.includes(requestedDensity as typeof density)
    ? requestedDensity as typeof density
    : density

  // ── Page state ──
  const page = Math.max(1, parseInt(query[pageParam] as string) || 1)
  const requestedPageSize = Math.max(1, parseInt(query[sizeParam] as string) || pageSize)
  const effectivePageSize = sizeChoices.includes(requestedPageSize) ? requestedPageSize : pageSize

  // ── Apply filters ──
  const filtered = useMemo(() => {
    let result = data
    if (quickFilter && quickFilterValue.trim()) {
      const needle = quickFilterValue.trim().toLowerCase()
      const searchColumns = visibleColumns.filter(col => quickFilterKeySet.has(col.key))
      result = result.filter(row => searchColumns.some(col => String(row[col.key] ?? '').toLowerCase().includes(needle)))
    }
    for (const [key, val] of Object.entries(filters)) {
      if (!val) continue
      const lower = val.toLowerCase()
      result = result.filter(row => {
        const cell = String(row[key] ?? '').toLowerCase()
        return cell.includes(lower)
      })
    }
    return result
  }, [data, filters, quickFilter, quickFilterValue, visibleColumns, quickFilterKeySet])

  // ── Apply sort ──
  const sorted = useMemo(() => {
    if (!sortKey) return filtered
    const col = visibleColumns.find(c => c.key === sortKey)
    if (!col?.sortable) return filtered

    return [...filtered].sort((a, b) => {
      const va = a[sortKey] ?? ''
      const vb = b[sortKey] ?? ''
      let cmp = 0
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb
      } else {
        cmp = String(va).localeCompare(String(vb))
      }
      return sortDir === 'desc' ? -cmp : cmp
    })
  }, [filtered, sortKey, sortDir, visibleColumns])

  // ── Apply pagination ──
  const totalRows = sorted.length
  const totalPages = Math.max(1, Math.ceil(totalRows / effectivePageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * effectivePageSize
  const pageData = sorted.slice(start, start + effectivePageSize)
  const pageRowIndexByKey = new Map(pageData.map((row, index) => [String(row[rowKey]), index]))
  const visibleColumnIndexByKey = new Map(visibleColumns.map((col, index) => [col.key, index]))
  const mergeByOrigin = new Map<string, NonNullable<typeof cellMerges>[number]>()
  const coveredMergeRangesByRow = new Map<number, { start: number; end: number }[]>()
  for (const merge of cellMerges || []) {
    const originRowIndex = pageRowIndexByKey.get(String(merge.rowKey))
    const originColumnIndex = visibleColumnIndexByKey.get(merge.columnKey)
    if (originRowIndex === undefined || originColumnIndex === undefined) continue
    const rowSpan = Math.max(1, Math.min(Number(merge.rowSpan) || 1, pageData.length - originRowIndex))
    const colSpan = Math.max(1, Math.min(Number(merge.colSpan) || 1, visibleColumns.length - originColumnIndex))
    if (rowSpan <= 1 && colSpan <= 1) continue
    mergeByOrigin.set(`${originRowIndex}:${originColumnIndex}`, { ...merge, rowSpan, colSpan })
    const coveredStart = originColumnIndex
    const coveredEnd = originColumnIndex + colSpan - 1
    for (let rowOffset = 0; rowOffset < rowSpan; rowOffset++) {
      const row = originRowIndex + rowOffset
      const startColumn = rowOffset === 0 ? originColumnIndex + 1 : coveredStart
      if (startColumn > coveredEnd) continue
      const ranges = coveredMergeRangesByRow.get(row) || []
      ranges.push({ start: startColumn, end: coveredEnd })
      coveredMergeRangesByRow.set(row, ranges)
    }
  }
  for (const ranges of coveredMergeRangesByRow.values()) {
    ranges.sort((a, b) => a.start - b.start)
  }

  function isCoveredMergedCell(rowIndex: number, columnIndex: number): boolean {
    const ranges = coveredMergeRangesByRow.get(rowIndex)
    if (!ranges?.length) return false
    let low = 0
    let high = ranges.length - 1
    while (low <= high) {
      const mid = (low + high) >> 1
      const range = ranges[mid]
      if (columnIndex < range.start) high = mid - 1
      else if (columnIndex > range.end) low = mid + 1
      else return true
    }
    return false
  }
  const selectedKeys = new Set(parseEncodedList(query[selectedParam]))
  const selectedColumnKeys = new Set(parseEncodedList(query[selectedColumnsParam]).filter(key => allColumnKeySet.has(key)))
  const selectedCellKeys = new Set(parseEncodedList(query[selectedCellsParam]))
  const expandedKeys = new Set(parseEncodedList(query[expandedQueryParam]))
  const pageKeys = pageData.map(row => String(row[rowKey]))
  const allPageSelected = pageKeys.length > 0 && pageKeys.every(key => selectedKeys.has(key))
  const activeCellValue = String(query[activeCellQueryParam] || '')
  const activeCellSep = activeCellValue.lastIndexOf(':')
  const activeRowKey = activeCellSep > 0 ? (() => {
    const value = activeCellValue.slice(0, activeCellSep)
    try { return decodeURIComponent(value) } catch { return value }
  })() : ''
  const activeColumnKey = activeCellSep > 0 ? (() => {
    const value = activeCellValue.slice(activeCellSep + 1)
    try { return decodeURIComponent(value) } catch { return value }
  })() : ''

  function serializeSelection(keys: string[]): string | null {
    return serializeEncodedList(keys)
  }

  function serializeExpanded(keys: string[]): string | null {
    return serializeEncodedList(keys)
  }

  function serializeCellKey(rowValue: string, columnValue: string): string {
    return `${encodeURIComponent(rowValue)}:${encodeURIComponent(columnValue)}`
  }

  function normalizeCellKey(rowValue: string, columnValue: string): string {
    return `${rowValue}:${columnValue}`
  }

  function rowSelectionPatch(key: string): DataGridPatch {
    const next = new Set(selectedKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return { [selectedParam]: serializeSelection(Array.from(next)) }
  }

  function pageSelectionPatch(): DataGridPatch {
    const next = new Set(selectedKeys)
    if (allPageSelected) {
      for (const key of pageKeys) next.delete(key)
    } else {
      for (const key of pageKeys) next.add(key)
    }
    return { [selectedParam]: serializeSelection(Array.from(next)) }
  }

  function columnSelectionPatch(key: string): DataGridPatch {
    const next = new Set(selectedColumnKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return { [selectedColumnsParam]: serializeEncodedList(Array.from(next)) }
  }

  function cellSelectionPatch(rowValue: string, columnValue: string): DataGridPatch {
    const key = normalizeCellKey(rowValue, columnValue)
    const next = new Set(selectedCellKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return { [selectedCellsParam]: serializeEncodedList(Array.from(next)) }
  }

  function safeDomId(value: unknown): string {
    return String(value).replace(/[^A-Za-z0-9_-]/g, '_')
  }

  function serializeActiveCell(rowValue: string, columnValue: string): string {
    return `${encodeURIComponent(rowValue)}:${encodeURIComponent(columnValue)}`
  }

  // Grid state changes use the model's sidecar patch path; DataGrid view does not emit href navigation.
  function queueQueryPatch(patch: DataGridPatch): void {
    emitDataGridWire(model, { kind: 'patch:before', gridId: partialPath, patch, mouseTool: activeMouseTool })
    model.patch(patch)
    emitDataGridWire(model, { kind: 'patch:after', gridId: partialPath, patch, mouseTool: activeMouseTool })
  }

  const filterKeys = visibleColumns.filter(col => col.filterable).map(col => col.key)

  function sortPatch(key: string): DataGridPatch {
    return {
      [sortParam]: key,
      [dirParam]: sortKey === key && sortDir === 'asc' ? 'desc' : 'asc',
      [pageParam]: 1,
    }
  }

  function pagePatch(p: number): DataGridPatch {
    return {
      [sortParam]: sortKey || null,
      [dirParam]: sortKey ? sortDir : null,
      [pageParam]: p,
    }
  }

  function clearFilterPatch(): DataGridPatch {
    const patch: DataGridPatch = { [pageParam]: 1, [quickFilterParam]: null }
    for (const key of filterKeys) patch[filterParam(key)] = null
    return patch
  }

  function clearSortPatch(): DataGridPatch {
    return { [sortParam]: null, [dirParam]: null, [pageParam]: 1 }
  }

  function clearGridStatePatch(): DataGridPatch {
    return {
      ...clearFilterPatch(),
      [sortParam]: null,
      [dirParam]: null,
      [selectedParam]: null,
      [selectedColumnsParam]: null,
      [selectedCellsParam]: null,
      [selModeQueryParam]: null,
      [expandedQueryParam]: null,
      [sizeParam]: null,
      [densityParam]: null,
      [columnsParam]: null,
      [columnOrderParam]: null,
      [activeCellQueryParam]: null,
    }
  }

  function pageSizePatch(size: number): DataGridPatch {
    return {
      [sizeParam]: size === pageSize ? null : size,
      [pageParam]: 1,
    }
  }

  function selectionModePatch(mode: DataGridSelectionMode): DataGridPatch {
    const patch: DataGridPatch = { [selModeQueryParam]: mode === selectionModes?.[0] ? null : mode }
    // Clear selection state when switching modes to avoid stale highlights
    patch[selectedParam] = null
    patch[selectedColumnsParam] = null
    patch[selectedCellsParam] = null
    return patch
  }

  function densityPatch(nextDensity: typeof density): DataGridPatch {
    return {
      [densityParam]: nextDensity === density ? null : nextDensity,
    }
  }

  function columnVisibilityPatch(key: string): DataGridPatch {
    if (!hideableKeySet.has(key)) return {}
    const next = new Set(visibleKeySet)
    if (next.has(key)) {
      if (next.size <= 1) return {}
      next.delete(key)
    } else {
      next.add(key)
    }
    return {
      [columnsParam]: serializeColumnList(allColumnKeys.filter(item => next.has(item))),
      [pageParam]: 1,
    }
  }

  function resetColumnsPatch(): DataGridPatch {
    return { [columnsParam]: null, [columnOrderParam]: null, [pageParam]: 1 }
  }

  function serializeColumnOrder(keys: string[]): string | null {
    const keySet = new Set(keys)
    const normalized = [
      ...keys.filter(key => allColumnKeySet.has(key)),
      ...allColumnKeys.filter(key => !keySet.has(key)),
    ]
    const sameAsDefault = normalized.length === allColumnKeys.length
      && normalized.every((key, index) => key === allColumnKeys[index])
    return sameAsDefault ? null : normalized.map(key => encodeURIComponent(key)).join(',')
  }

  function columnOrderPatch(key: string, direction: -1 | 1): DataGridPatch {
    const order = [...orderedColumnKeys]
    const index = order.indexOf(key)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return {}
    const [item] = order.splice(index, 1)
    order.splice(nextIndex, 0, item)
    return { [columnOrderParam]: serializeColumnOrder(order), [pageParam]: 1 }
  }

  function activeCellPatch(rowValue: string, columnValue: string): DataGridPatch {
    const isSame = activeRowKey === rowValue && activeColumnKey === columnValue
    return { [activeCellQueryParam]: isSame ? null : serializeActiveCell(rowValue, columnValue) }
  }

  function gridCellPatch(rowValue: string, columnValue: string): DataGridPatch {
    return {
      ...(activeCell ? activeCellPatch(rowValue, columnValue) : {}),
      ...(cellSelectionEnabled ? cellSelectionPatch(rowValue, columnValue) : {}),
    }
  }

  type GridPatchCallback = 'selection' | 'columns' | 'cells' | 'expanded' | 'activeCell'

  function notifyPatchCallbacks(patch: DataGridPatch, callbacks: GridPatchCallback[] = []): void {
    for (const callback of callbacks) {
      if (callback === 'selection' && onSelectionChange) {
        const value = parseEncodedList(patch[selectedParam])
        emitDataGridWire(model, { kind: 'selection:change', gridId: partialPath, patch, value, mouseTool: activeMouseTool })
        onSelectionChange(value)
      } else if (callback === 'columns' && onColumnSelectionChange) {
        const value = parseEncodedList(patch[selectedColumnsParam]).filter(key => allColumnKeySet.has(key))
        emitDataGridWire(model, { kind: 'column-selection:change', gridId: partialPath, patch, value, mouseTool: activeMouseTool })
        onColumnSelectionChange(value)
      } else if (callback === 'cells' && onCellSelectionChange) {
        const value = parseEncodedList(patch[selectedCellsParam])
        emitDataGridWire(model, { kind: 'cell-selection:change', gridId: partialPath, patch, value, mouseTool: activeMouseTool })
        onCellSelectionChange(value)
      } else if (callback === 'expanded' && onExpandedChange) {
        const value = parseEncodedList(patch[expandedQueryParam])
        emitDataGridWire(model, { kind: 'expanded:change', gridId: partialPath, patch, value, mouseTool: activeMouseTool })
        onExpandedChange(value)
      } else if (callback === 'activeCell' && onActiveCellChange) {
        const value = String(patch[activeCellQueryParam] || '')
        const sep = value.lastIndexOf(':')
        if (sep > 0) {
          const rowValue = value.slice(0, sep)
          const columnValue = value.slice(sep + 1)
          const next = {
            rowKey: decodeURIComponent(rowValue),
            columnKey: decodeURIComponent(columnValue),
          }
          emitDataGridWire(model, { kind: 'active-cell:change', gridId: partialPath, patch, value: next, mouseTool: activeMouseTool })
          onActiveCellChange(next)
        } else {
          emitDataGridWire(model, { kind: 'active-cell:change', gridId: partialPath, patch, value: null, mouseTool: activeMouseTool })
          onActiveCellChange(null)
        }
      }
    }
  }

  function handleGridPatch(args: any): void {
    const patch = (args?.patch || args || {}) as DataGridPatch
    const callbacks = Array.isArray(args?.callbacks) ? args.callbacks as GridPatchCallback[] : []
    notifyPatchCallbacks(patch, callbacks)
    queueQueryPatch(patch)
  }
  const handleGridPatchEvent = useParameterizedEventHandler(handleGridPatch, [
    selectedParam,
    selectedColumnsParam,
    selectedCellsParam,
    expandedQueryParam,
    activeCellQueryParam,
  ])

  function editorType(col: typeof columns[number]): 'string' | 'number' | 'boolean' | 'date' | 'select' | 'custom' {
    if (col.dataType) return col.dataType
    if (col.editType === 'number') return 'number'
    if (col.editType === 'checkbox') return 'boolean'
    if (col.editType === 'select') return 'select'
    return 'string'
  }

  function defaultEditor(col: typeof columns[number], id: string, value: any, row: T): WriterNode {
    const dataType = editorType(col)
    const mapped = editorMapping?.[dataType]
    if (mapped) return mapped({ id, value, row, column: col, dataType })
    if (dataType === 'custom') {
      return <input type="text" id={id} value={String(value ?? '')} class="stdui-grid-edit" disabled />
    }
    if (dataType === 'select' || col.editType === 'select') {
      return (
        <select id={id} class="stdui-grid-edit">
          {(col.editOptions || []).map(opt => (
            <option value={opt.value} selected={String(value) === opt.value}>{opt.label}</option>
          ))}
        </select>
      )
    }
    if (dataType === 'boolean') return <input type="checkbox" id={id} checked={!!value} class="stdui-grid-edit" />
    if (dataType === 'number') return <input type="number" id={id} value={String(value ?? '')} class="stdui-grid-edit" />
    if (dataType === 'date') return <input type="date" id={id} value={String(value ?? '')} class="stdui-grid-edit" />
    return <input type="text" id={id} value={String(value ?? '')} class="stdui-grid-edit" />
  }

  function patchArgs(patch: DataGridPatch, callbacks: GridPatchCallback[] = []): string {
    return JSON.stringify(callbacks.length ? { patch, callbacks } : { patch })
  }

  function queryButton(label: any, patch: DataGridPatch, className: string, callbacks: GridPatchCallback[] = []): WriterNode {
    return <button type="button" class={className} data-query-patch={JSON.stringify(patch)} data-sidecar-args={patchArgs(patch, callbacks)} onClick={handleGridPatchEvent}>{label}</button>
  }

  const mouseToolRibbonModel = useRibbonModel({
    className: 'stdui-grid-tool-ribbon',
    ariaLabel: 'Grid mouse tools',
    items: [
      {
        id: 'pointer',
        label: 'Pointer',
        active: activeMouseTool.kind === 'normal',
        command: {
          queryPatch: { [mouseToolQueryParam]: 'normal' },
          sidecarArgs: patchArgs({ [mouseToolQueryParam]: 'normal' }),
          onClick: handleGridPatchEvent,
        },
      },
      {
        id: 'cell-select',
        label: 'Select cells',
        active: activeMouseTool.kind === 'cell-select',
        command: {
          queryPatch: { [mouseToolQueryParam]: 'cell-select' },
          sidecarArgs: patchArgs({ [mouseToolQueryParam]: 'cell-select' }),
          onClick: handleGridPatchEvent,
        },
      },
    ],
  })

  // ── Mutation callbacks via sidecar mechanism ──

  // Delete: useAction — simple server-side callback
  const handleDelete = useParameterizedEventHandler((args: any) => {
    if (onDelete) onDelete(args.key)
  }, [!!onDelete])

  // Inline edit: client reads DOM, then calls a normal sidecar handler so the
  // framework returns the grid partial through the same __rc protocol as every
  // other STDUI interaction.
  // Only register these hooks when the grid is actually editable; read-only
  // report grids should not inject unused server-call scripts.
  const handleEditServer = useEventHandler((args: any) => {
    if (onEdit) onEdit(args.key, args.field, args.value)
  }, [!!onEdit])
  const handleEditId = (handleEditServer as any).__sidecarId as string | undefined
  const handleEdit = onEdit ? useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const key = btn.dataset.rowKey!
    const field = btn.dataset.field!
    const inputId = btn.dataset.inputId!
    const editorType = btn.dataset.editorType || 'string'
    const el = document.getElementById(inputId) as HTMLInputElement
    let value: any = el?.value ?? ''
    if (el?.type === 'checkbox') value = el.checked
    else if (el?.tagName === 'SELECT') value = (el as unknown as HTMLSelectElement).value
    if (editorType === 'number') {
      const n = Number(value)
      value = Number.isFinite(n) ? n : null
    } else if (editorType === 'boolean') {
      value = !!value
    }
    __rc(__deps.handlerId, { key, field, value }, __deps.partialPath)
  }, { handlerId: handleEditId || '', partialPath }) : undefined

  // Add row: same __rc partial protocol as inline edit.
  const addableColumns = columns.map(c => c.key)
  const handleAddServer = useEventHandler((args: any) => {
    if (onAdd) onAdd(args.row)
  }, [!!onAdd])
  const handleAddId = (handleAddServer as any).__sidecarId as string | undefined
  const handleAddRow = onAdd ? useClientFunction(function () {
    const row: Record<string, string> = {}
    for (const col of __deps.columns) {
      const el = document.getElementById(`add_${col}`) as HTMLInputElement
      if (el) {
        if (el.type === 'checkbox') row[col] = String(el.checked)
        else row[col] = el.value
      }
    }
    __rc(__deps.handlerId, { row }, __deps.partialPath)
  }, { columns: addableColumns, handlerId: handleAddId || '', partialPath }) : undefined

  // ── CSS ──
  const gridClasses = [
    'stdui-grid',
    `stdui-grid-preset-${preset}`,
    `stdui-grid-density-${effectiveDensity}`,
    bordered ? 'stdui-grid-bordered' : '',
    striped ? 'stdui-grid-striped' : '',
    hover ? 'stdui-grid-hover' : '',
    stickyHeader ? 'stdui-grid-sticky-header' : '',
    `stdui-grid-mouse-${activeMouseTool.kind}`,
    activeMouseTool.active ? 'stdui-grid-mouse-active' : '',
    activeMouseTool.className || '',
    className || '',
  ].filter(Boolean).join(' ')
  const scrollStyle = maxHeight ? { maxHeight } : undefined
  const gridStyle = {
    '--stdui-grid-row-height': defaultRowHeight || (preset === 'table' ? '1.65rem' : '1.7rem'),
    '--stdui-grid-header-height': defaultHeaderHeight || (preset === 'table' ? '1.85rem' : '1.9rem'),
    '--stdui-grid-mouse-cursor': activeMouseTool.cursor,
    ...(activeMouseTool.style || {}),
  }
  const effectiveDefaultColumnWidth = defaultColumnWidth || (preset === 'table' ? '6.5rem' : '7rem')

  function widthSum(widths: string[]): string {
    if (widths.length === 0) return '0'
    return widths.length === 1 ? widths[0] : `calc(${widths.join(' + ')})`
  }

  function buildLeftStickyOffsets(widths: string[], baseWidths: string[]): string[] {
    const offsets: string[] = []
    const running = [...baseWidths]
    for (const width of widths) {
      offsets.push(widthSum(running))
      running.push(width)
    }
    return offsets
  }

  function buildRightStickyOffsets(widths: string[]): string[] {
    const offsets = new Array<string>(widths.length)
    const running: string[] = []
    for (let index = widths.length - 1; index >= 0; index--) {
      offsets[index] = widthSum(running)
      running.push(widths[index])
    }
    return offsets
  }

  function columnFixedSide(index: number): 'left' | 'right' | undefined {
    const explicit = visibleColumns[index]?.fixed
    if (explicit) return explicit
    if (fixedLeftColumns > 0 && index < fixedLeftColumns) return 'left'
    if (fixedRightColumns > 0 && index >= visibleColumns.length - fixedRightColumns) return 'right'
    return undefined
  }

  function columnClass(col: typeof columns[number], index: number, value?: any, row?: T): string {
    const extraCellClass = typeof col.cellClassName === 'function' && row
      ? col.cellClassName(value, row)
      : typeof col.cellClassName === 'string'
        ? col.cellClassName
        : ''
    return [
      col.align ? `stdui-align-${col.align}` : '',
      col.nowrap ? 'stdui-grid-nowrap' : '',
      col.wrap ? 'stdui-grid-wrap' : '',
      columnFixedSide(index) ? `stdui-grid-fixed-${columnFixedSide(index)}` : '',
      extraCellClass,
    ].filter(Boolean).join(' ')
  }

  function cellClass(col: typeof columns[number], index: number, value: any, row: T): string {
    const key = String(row[rowKey])
    return [
      columnClass(col, index, value, row),
      activeCell && activeRowKey === key && activeColumnKey === col.key ? 'stdui-grid-active-cell' : '',
      columnSelectionEnabled && selectedColumnKeys.has(col.key) ? 'stdui-grid-selected-column' : '',
      cellSelectionEnabled && selectedCellKeys.has(normalizeCellKey(key, col.key)) ? 'stdui-grid-selected-cell' : '',
    ].filter(Boolean).join(' ')
  }

  const selectionColumnWidth = '34px'
  const expanderColumnWidth = '34px'
  const rowNumberColumnWidth = '46px'

  function leadingStickyWidths(): string[] {
    const widths: string[] = []
    if (expandableRows) widths.push(expanderColumnWidth)
    if (rowSelectionEnabled) widths.push(selectionColumnWidth)
    if (rowNumbers) widths.push(rowNumberColumnWidth)
    return widths
  }

  const visibleColumnWidths = visibleColumns.map(col => col.width || col.minWidth || effectiveDefaultColumnWidth)
  const leadingStickyBaseWidths = leadingStickyWidths()
  const leftStickyOffsets = buildLeftStickyOffsets(visibleColumnWidths, leadingStickyBaseWidths)
  const rightStickyOffsets = buildRightStickyOffsets(visibleColumnWidths)
  const tableMinWidth = widthSum([
    ...leadingStickyBaseWidths,
    ...visibleColumnWidths,
    ...(onEdit || onDelete ? ['80px'] : []),
  ])
  const tableStyle = {
    ...(tableLayout === 'fixed' ? { tableLayout: 'fixed' } : {}),
    minWidth: tableMinWidth,
  }

  function expanderCellStyle(rowIndex?: number): Record<string, string> | undefined {
    const style: Record<string, string> = {}
    if (leadingColumnFixed()) style.left = '0'
    if (typeof rowIndex === 'number') Object.assign(style, rowStickyStyle(rowIndex) || {})
    return Object.keys(style).length ? style : undefined
  }

  function stickyOffset(index: number, side: 'left' | 'right'): string {
    return side === 'left' ? leftStickyOffsets[index] : rightStickyOffsets[index]
  }

  function rowNumberOffset(): string {
    const widths: string[] = []
    if (expandableRows) widths.push(expanderColumnWidth)
    if (rowSelectionEnabled) widths.push(selectionColumnWidth)
    if (widths.length === 0) return '0'
    return widths.length === 1 ? widths[0] : `calc(${widths.join(' + ')})`
  }

  function leadingColumnFixed(): boolean {
    return fixedLeftColumns > 0 || rowNumbers || rowSelectionEnabled || expandableRows
  }

  function spreadsheetColumnLabel(index: number): string {
    let n = index + 1
    let label = ''
    while (n > 0) {
      n -= 1
      label = String.fromCharCode(65 + (n % 26)) + label
      n = Math.floor(n / 26)
    }
    return label
  }

  function columnStyle(col: typeof columns[number], index: number): Record<string, string> | undefined {
    const style: Record<string, string> = {}
    const overrideWidth = columnWidths?.[col.key]
    const width = overrideWidth || col.width
    if (width) style.width = width
    style.minWidth = col.minWidth || width || effectiveDefaultColumnWidth
    if (col.maxWidth) style.maxWidth = col.maxWidth
    const fixedSide = columnFixedSide(index)
    if (fixedSide === 'left') style.left = stickyOffset(index, 'left')
    if (fixedSide === 'right') style.right = stickyOffset(index, 'right')
    return Object.keys(style).length ? style : undefined
  }

  function rowFixedSide(rowIndex: number): 'top' | 'bottom' | undefined {
    if (fixedTopRows > 0 && rowIndex < fixedTopRows) return 'top'
    if (fixedBottomRows > 0 && rowIndex >= pageData.length - fixedBottomRows) return 'bottom'
    return undefined
  }

  function rowClass(rowIndex: number): string {
    const fixedSide = rowFixedSide(rowIndex)
    const key = String(pageData[rowIndex]?.[rowKey] ?? '')
    return [
      'stdui-grid-row',
      fixedSide ? `stdui-grid-row-fixed-${fixedSide}` : '',
      activeCell && activeRowKey === key ? 'stdui-grid-active-row' : '',
    ].filter(Boolean).join(' ')
  }

  function rowStickyStyle(rowIndex: number): Record<string, string> | undefined {
    const fixedSide = rowFixedSide(rowIndex)
    if (fixedSide === 'top') {
      return {
        top: `calc(var(--stdui-grid-header-height, 2.4rem) + ${rowIndex} * var(--stdui-grid-row-height, 2.25rem))`,
      }
    }
    if (fixedSide === 'bottom') {
      return {
        bottom: `calc(${pageData.length - rowIndex - 1} * var(--stdui-grid-row-height, 2.25rem))`,
      }
    }
    return undefined
  }

  function rowHeightStyle(row: T): Record<string, string> | undefined {
    const height = rowHeights?.[String(row[rowKey])]
    return height ? { height } : undefined
  }

  function cellStyle(col: typeof columns[number], colIndex: number, rowIndex: number, row?: T): Record<string, string> | undefined {
    const style = {
      ...(columnStyle(col, colIndex) || {}),
      ...(rowStickyStyle(rowIndex) || {}),
      ...(row ? rowHeightStyle(row) || {} : {}),
    }
    return Object.keys(style).length ? style : undefined
  }

  function selectionCellStyle(rowIndex?: number): Record<string, string> | undefined {
    const style: Record<string, string> = {}
    if (leadingColumnFixed()) style.left = expandableRows ? expanderColumnWidth : '0'
    if (typeof rowIndex === 'number') Object.assign(style, rowStickyStyle(rowIndex) || {})
    return Object.keys(style).length ? style : undefined
  }

  function rowNumberCellStyle(rowIndex?: number): Record<string, string> | undefined {
    const style: Record<string, string> = { left: rowNumberOffset() }
    if (typeof rowIndex === 'number') Object.assign(style, rowStickyStyle(rowIndex) || {})
    return style
  }

  function summarySourceRows(): T[] {
    if (summaryScope === 'page') return pageData
    if (summaryScope === 'all') return data
    return filtered
  }

  function numericValues(rows: T[], key: string): number[] {
    return rows
      .map(row => Number(row[key]))
      .filter(value => Number.isFinite(value))
  }

  function formatSummaryNumber(value: number): string {
    if (!Number.isFinite(value)) return '-'
    return Number.isInteger(value) ? String(value) : value.toFixed(2)
  }

  function summaryCell(col: typeof columns[number]): any {
    if (!col.summary) return ''
    const rows = summarySourceRows()
    if (typeof col.summary === 'function') return col.summary(rows, pageData, col)
    if (col.summary === 'count') return formatSummaryNumber(rows.length)
    const values = numericValues(rows, col.key)
    if (!values.length) return '-'
    if (col.summary === 'sum') return formatSummaryNumber(values.reduce((sum, value) => sum + value, 0))
    if (col.summary === 'avg') return formatSummaryNumber(values.reduce((sum, value) => sum + value, 0) / values.length)
    if (col.summary === 'min') return formatSummaryNumber(Math.min(...values))
    if (col.summary === 'max') return formatSummaryNumber(Math.max(...values))
    return ''
  }

  function sortSummary(): string {
    if (!sortKey) return 'none'
    const col = columns.find(item => item.key === sortKey)
    return `${col?.label || sortKey} ${sortDir}`
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const hasQuickFilter = quickFilterValue.trim().length > 0

  // ── Render ──
  const gridContent = (
    <div class={gridClasses} style={gridStyle}>
      {title && <h2 class="stdui-grid-title">{title}</h2>}

      {toolbar && (
        <div class="stdui-grid-toolbar">
          <div class="stdui-grid-status">
            <span><b>{totalRows}</b> rows</span>
            <span><b>{filtered.length}</b> filtered</span>
            <span><b>{effectivePageSize}</b> / page</span>
            {quickFilter && hasQuickFilter && <span>search <b>{quickFilterValue}</b></span>}
            {columnChooser && <span><b>{visibleColumns.length}</b> / {columns.length} cols</span>}
            <span>sort <b>{sortSummary()}</b></span>
            {activeCell && activeRowKey && activeColumnKey && <span>cell <b>{activeColumnKey}:{activeRowKey}</b></span>}
            {rowSelectionEnabled && <span><b>{selectedKeys.size}</b> rows selected</span>}
            {columnSelectionEnabled && <span><b>{selectedColumnKeys.size}</b> cols selected</span>}
            {cellSelectionEnabled && <span><b>{selectedCellKeys.size}</b> cells selected</span>}
            {expandableRows && <span><b>{expandedKeys.size}</b> expanded</span>}
          </div>
          <div class="stdui-grid-tools">
            {sizeChoices.length > 1 && (
              <span class="stdui-grid-size-options">
                {sizeChoices.map(size => (
                  size === effectivePageSize
                    ? <span class="stdui-btn stdui-btn-xs stdui-btn-active">{size}</span>
                    : queryButton(String(size), pageSizePatch(size), 'stdui-btn stdui-btn-xs stdui-btn-ghost')
                ))}
              </span>
            )}
            {densityChoices.length > 1 && (
              <span class="stdui-grid-density-options">
                {densityChoices.map(item => (
                  item === effectiveDensity
                    ? <span class="stdui-btn stdui-btn-xs stdui-btn-active">{item}</span>
                    : queryButton(item, densityPatch(item), 'stdui-btn stdui-btn-xs stdui-btn-ghost')
                ))}
              </span>
            )}
            {selectionModes && selectionModes.length > 1 && (
              <span class="stdui-grid-mode-options">
                {selectionModes.map(mode => (
                  (querySelMode || selectionModes[0]) === mode
                    ? <span class="stdui-btn stdui-btn-xs stdui-btn-active">{mode}</span>
                    : queryButton(mode, selectionModePatch(mode), 'stdui-btn stdui-btn-xs stdui-btn-ghost')
                ))}
              </span>
            )}
            {showColumnChooser && (
              <span class="stdui-grid-column-options">
                {columns.filter(col => hideableKeySet.has(col.key)).map(col => (
                  visibleKeySet.has(col.key)
                    ? queryButton(col.label, columnVisibilityPatch(col.key), 'stdui-btn stdui-btn-xs stdui-btn-active stdui-grid-column-chip')
                    : queryButton(col.label, columnVisibilityPatch(col.key), 'stdui-btn stdui-btn-xs stdui-btn-ghost stdui-grid-column-chip stdui-grid-column-hidden')
                ))}
                {hiddenColumnCount > 0 && queryButton('All cols', resetColumnsPatch(), 'stdui-btn stdui-btn-xs')}
              </span>
            )}
            {preset === 'excel' && cellSelectionEnabled && (
              <Ribbon model={mouseToolRibbonModel} />
            )}
            {columnOrdering && visibleColumns.length > 1 && (
              <span class="stdui-grid-order-options">
                {visibleColumns.map((col, index) => (
                  <span class="stdui-grid-order-chip">
                    <span>{col.label}</span>
                    {index > 0 && queryButton('‹', columnOrderPatch(col.key, -1), 'stdui-btn stdui-btn-xs stdui-btn-ghost stdui-grid-order-btn')}
                    {index < visibleColumns.length - 1 && queryButton('›', columnOrderPatch(col.key, 1), 'stdui-btn stdui-btn-xs stdui-btn-ghost stdui-grid-order-btn')}
                  </span>
                ))}
                {queryOrderKeys.length > 0 && queryButton('Reset order', { [columnOrderParam]: null, [pageParam]: 1 }, 'stdui-btn stdui-btn-xs')}
              </span>
            )}
            {sortKey && queryButton('Clear sort', clearSortPatch(), 'stdui-btn stdui-btn-xs stdui-btn-ghost')}
            {(activeFilterCount > 0 || hasQuickFilter) && queryButton('Clear filters', clearFilterPatch(), 'stdui-btn stdui-btn-xs stdui-btn-ghost')}
            {(sortKey || activeFilterCount > 0 || hasQuickFilter || selectedKeys.size > 0 || selectedColumnKeys.size > 0 || selectedCellKeys.size > 0 || expandedKeys.size > 0 || hiddenColumnCount > 0 || queryOrderKeys.length > 0 || activeCellValue) && queryButton('Reset grid', clearGridStatePatch(), 'stdui-btn stdui-btn-xs')}
          </div>
        </div>
      )}

      {/* Filter bar — sidecar event only, no normal form navigation. */}
      {(quickFilter || visibleColumns.some(c => c.filterable)) && (
        <div class="stdui-grid-filters">
          {quickFilter && (
            <div class="stdui-grid-filter stdui-grid-quick-filter">
              <label for={quickFilterParam}>Search</label>
              <input
                type="text"
                name={quickFilterParam}
                id={quickFilterParam}
                value={quickFilterValue}
                placeholder={quickFilterPlaceholder}
                onInput={(value: string) => queueQueryPatch({
                  [quickFilterParam]: value || null,
                  [pageParam]: 1,
                })}
              />
            </div>
          )}
          {visibleColumns.filter(c => c.filterable).map(col => (
            <div class="stdui-grid-filter">
              <label for={filterParam(col.key)}>{col.label}</label>
              <input
                type="text"
                name={filterParam(col.key)}
                id={filterParam(col.key)}
                value={filters[col.key] || ''}
                placeholder={`Filter ${col.label}...`}
                onInput={(value: string) => queueQueryPatch({
                  [filterParam(col.key)]: value || null,
                  [pageParam]: 1,
                })}
              />
            </div>
          ))}
          {queryButton('Clear', clearFilterPatch(), 'stdui-btn stdui-btn-sm stdui-btn-ghost')}
        </div>
      )}

      {/* Table */}
      <div class="stdui-grid-scroll" style={scrollStyle}>
      <table class="stdui-grid-table" style={tableStyle}>
        <thead>
          <tr>
            {expandableRows && (
              <th class={`stdui-grid-expander ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={expanderCellStyle()} aria-label="Expand rows">
                +
              </th>
            )}
            {rowSelectionEnabled && (
              <th class={`stdui-grid-check ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={selectionCellStyle()}>
                <input
                  type="checkbox"
                  name="_select_all"
                  checked={allPageSelected}
                  aria-label="Select page rows"
                  data-query-patch={JSON.stringify(pageSelectionPatch())}
                  data-sidecar-args={patchArgs(pageSelectionPatch(), ['selection'])}
                  onClick={handleGridPatchEvent}
                />
              </th>
            )}
            {rowNumbers && (
              <th class="stdui-grid-th stdui-grid-rownum stdui-grid-fixed-left" style={rowNumberCellStyle()}>
                #
              </th>
            )}
            {visibleColumns.map((col, index) => (
              <th
                style={columnStyle(col, index)}
                class={`stdui-grid-th ${columnClass(col, index)} ${columnSelectionEnabled && selectedColumnKeys.has(col.key) ? 'stdui-grid-selected-column' : ''} ${col.headerClassName || ''}`}
              >
                {columnSelectionEnabled ? (
                  <button
                    type="button"
                    class="stdui-grid-column-select"
                    data-query-patch={JSON.stringify(columnSelectionPatch(col.key))}
                    data-sidecar-args={patchArgs(columnSelectionPatch(col.key), ['columns'])}
                    onClick={handleGridPatchEvent}
                  >
                    <span class="stdui-grid-head-text">
                      {columnLetters && <span class="stdui-grid-col-letter">{spreadsheetColumnLabel(index)}</span>}
                      <span>{col.label}</span>
                    </span>
                  </button>
                ) : col.sortable ? (
                  <button
                    type="button"
                    class="stdui-grid-sort"
                    data-query-patch={JSON.stringify(sortPatch(col.key))}
                    data-sidecar-args={patchArgs(sortPatch(col.key))}
                    onClick={handleGridPatchEvent}
                  >
                    <span class="stdui-grid-head-text">
                      {columnLetters && <span class="stdui-grid-col-letter">{spreadsheetColumnLabel(index)}</span>}
                      <span>{col.label}</span>
                    </span>
                    {sortKey === col.key && (
                      <span class="stdui-sort-icon">{sortDir === 'asc' ? ' ▲' : ' ▼'}</span>
                    )}
                  </button>
                ) : (
                  <span class="stdui-grid-head-text">
                    {columnLetters && <span class="stdui-grid-col-letter">{spreadsheetColumnLabel(index)}</span>}
                    <span>{col.label}</span>
                  </span>
                )}
              </th>
            ))}
            {(onEdit || onDelete) && <th class="stdui-grid-th-actions">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {pageData.length === 0 ? (
            <tr>
              <td colSpan={visibleColumns.length + (expandableRows ? 1 : 0) + (rowSelectionEnabled ? 1 : 0) + (rowNumbers ? 1 : 0) + (onEdit || onDelete ? 1 : 0)} class="stdui-grid-empty">
                {emptyMessage}
              </td>
            </tr>
          ) : pageData.map((row, rowIndex) => (
            <seq>
              <tr class={rowClass(rowIndex)} data-key={String(row[rowKey])}>
                {expandableRows && (
                  <td class={`stdui-grid-expander ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={expanderCellStyle(rowIndex)}>
                    <button
                      type="button"
                      class="stdui-grid-expander-trigger"
                      aria-expanded={expandedKeys.has(String(row[rowKey]))}
                      data-query-patch={JSON.stringify({ [expandedQueryParam]: (() => {
                        const next = new Set(expandedKeys)
                        const key = String(row[rowKey])
                        if (next.has(key)) next.delete(key)
                        else next.add(key)
                        return serializeExpanded(Array.from(next))
                      })() })}
                      data-sidecar-args={patchArgs({ [expandedQueryParam]: (() => {
                        const next = new Set(expandedKeys)
                        const key = String(row[rowKey])
                        if (next.has(key)) next.delete(key)
                        else next.add(key)
                        return serializeExpanded(Array.from(next))
                      })() }, ['expanded'])}
                      onClick={handleGridPatchEvent}
                    >
                      {expandedKeys.has(String(row[rowKey])) ? '−' : '+'}
                    </button>
                  </td>
                )}
                {rowSelectionEnabled && (
                  <td class={`stdui-grid-check ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={selectionCellStyle(rowIndex)}>
                    <input
                      type="checkbox"
                      name="_selected"
                      value={String(row[rowKey])}
                      checked={selectedKeys.has(String(row[rowKey]))}
                      aria-label={`Select row ${String(row[rowKey])}`}
                      data-query-patch={JSON.stringify(rowSelectionPatch(String(row[rowKey])))}
                      data-sidecar-args={patchArgs(rowSelectionPatch(String(row[rowKey])), ['selection'])}
                      onClick={handleGridPatchEvent}
                    />
                  </td>
                )}
                {rowNumbers && (
                  <td class="stdui-grid-td stdui-grid-rownum stdui-grid-fixed-left" style={rowNumberCellStyle(rowIndex)}>
                    {start + rowIndex + 1}
                  </td>
                )}
                {visibleColumns.map((col, index) => {
                  if (isCoveredMergedCell(rowIndex, index)) return null
                  const value = row[col.key]
                  const clickableCell = activeCell || cellSelectionEnabled
                  const merge = mergeByOrigin.get(`${rowIndex}:${index}`)
                  const mergedClass = merge ? `stdui-grid-merged-cell ${merge.className || ''}` : ''
                  const mergedStyle = merge?.style
                    ? { ...(cellStyle(col, index, rowIndex, row) || {}), ...merge.style }
                    : cellStyle(col, index, rowIndex, row)
                  if (col.editable && onEdit) {
                    const inputId = `edit_${safeDomId(row[rowKey])}_${safeDomId(col.key)}`
                    return (
                      <td
                        class={`stdui-grid-td ${cellClass(col, index, value, row)} ${mergedClass}`}
                        style={mergedStyle}
                        rowspan={merge?.rowSpan}
                        colspan={merge?.colSpan}
                      >
                        <div class="stdui-grid-inline-edit">
                          {col.editRender ? (
                            col.editRender({ id: inputId, value, row, column: col, dataType: editorType(col) })
                          ) : (
                            defaultEditor(col, inputId, value, row)
                          )}
                          <button type="button" class="stdui-btn stdui-btn-xs" onClick={handleEdit} data-row-key={String(row[rowKey])} data-field={col.key} data-input-id={inputId} data-editor-type={editorType(col)}>✓</button>
                        </div>
                      </td>
                    )
                  }
                  return (
                    <td
                      class={`stdui-grid-td ${cellClass(col, index, value, row)} ${clickableCell ? 'stdui-grid-cell-trigger' : ''} ${mergedClass}`}
                      style={mergedStyle}
                      rowspan={merge?.rowSpan}
                      colspan={merge?.colSpan}
                      data-query-patch={clickableCell ? JSON.stringify(gridCellPatch(String(row[rowKey]), col.key)) : undefined}
                      data-sidecar-args={clickableCell ? patchArgs(gridCellPatch(String(row[rowKey]), col.key), [
                        ...(activeCell ? ['activeCell' as const] : []),
                        ...(cellSelectionEnabled ? ['cells' as const] : []),
                      ]) : undefined}
                      onClick={clickableCell ? handleGridPatchEvent : undefined}
                    >
                      {merge?.render ? merge.render(value, row, col) : col.render ? col.render(value, row) : String(value ?? '')}
                    </td>
                  )
                })}
                {(onEdit || onDelete) && (
                  <td class="stdui-grid-td-actions" style={rowStickyStyle(rowIndex)}>
                    {onDelete && (
                      <button type="button" class="stdui-btn stdui-btn-xs stdui-btn-danger"
                        data-sidecar-args={JSON.stringify({ key: row[rowKey] })}
                        onClick={handleDelete}>✕</button>
                    )}
                  </td>
                )}
              </tr>
              {expandableRows && expandedKeys.has(String(row[rowKey])) && (
                <tr class="stdui-grid-expanded-row" data-expanded-key={String(row[rowKey])}>
                  <td class="stdui-grid-expanded-cell" colSpan={visibleColumns.length + (expandableRows ? 1 : 0) + (rowSelectionEnabled ? 1 : 0) + (rowNumbers ? 1 : 0) + (onEdit || onDelete ? 1 : 0)}>
                    {renderExpandedRow ? renderExpandedRow(row) : <pre>{JSON.stringify(row, null, 2)}</pre>}
                  </td>
                </tr>
              )}
            </seq>
          ))}
        </tbody>
        {summaryRow && (
          <tfoot>
            <tr class="stdui-grid-summary-row">
              {expandableRows && (
                <td class={`stdui-grid-summary-cell stdui-grid-expander ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={expanderCellStyle()}>
                  Σ
                </td>
              )}
              {rowSelectionEnabled && (
                <td class={`stdui-grid-summary-cell stdui-grid-check ${leadingColumnFixed() ? 'stdui-grid-fixed-left' : ''}`} style={selectionCellStyle()}>
                  Σ
                </td>
              )}
              {rowNumbers && (
                <td class="stdui-grid-summary-cell stdui-grid-rownum stdui-grid-fixed-left" style={rowNumberCellStyle()}>
                  Σ
                </td>
              )}
              {visibleColumns.map((col, index) => (
                <td class={`stdui-grid-summary-cell ${columnClass(col, index)}`} style={columnStyle(col, index)}>
                  {summaryCell(col)}
                </td>
              ))}
              {(onEdit || onDelete) && <td class="stdui-grid-summary-cell stdui-grid-td-actions" />}
            </tr>
          </tfoot>
        )}
      </table>
      </div>

      {/* Add row — useClientFunction reads DOM, useServerFunction applies */}
      {addable && onAdd && (
        <div class="stdui-grid-add-form">
          {columns.map(col => (
            <div class="stdui-grid-add-field">
              <label for={`add_${col.key}`}>{col.label}</label>
              {col.editType === 'select' ? (
                <select id={`add_${col.key}`} class="stdui-input">
                  <option value="">—</option>
                  {(col.editOptions || []).map(opt => (
                    <option value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              ) : col.editType === 'checkbox' ? (
                <input type="checkbox" id={`add_${col.key}`} class="stdui-input" />
              ) : (
                <input
                  type={col.editType || 'text'}
                  id={`add_${col.key}`}
                  placeholder={col.label}
                  class="stdui-input"
                />
              )}
            </div>
          ))}
          <button type="button" class="stdui-btn stdui-btn-primary" onClick={handleAddRow}>+ Add Row</button>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div class="stdui-grid-pager">
          <span class="stdui-grid-info">
            {start + 1}–{Math.min(start + effectivePageSize, totalRows)} of {totalRows}
          </span>
          <div class="stdui-grid-pages">
            {safePage > 1 && queryButton('‹ Prev', pagePatch(safePage - 1), 'stdui-btn stdui-btn-sm')}
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
              .map(p => (
                p === safePage
                  ? <span class="stdui-btn stdui-btn-sm stdui-btn-active">{p}</span>
                  : queryButton(String(p), pagePatch(p), 'stdui-btn stdui-btn-sm')
              ))}
            {safePage < totalPages && queryButton('Next ›', pagePatch(safePage + 1), 'stdui-btn stdui-btn-sm')}
          </div>
        </div>
      )}

      {(rowSelectionEnabled && selectedKeys.size > 0) && (
        <div class="stdui-grid-selection">
          <span>{selectedKeys.size} rows selected</span>
          {queryButton('Clear selection', { [selectedParam]: null }, 'stdui-btn stdui-btn-sm stdui-btn-ghost')}
        </div>
      )}
      {columnSelectionEnabled && selectedColumnKeys.size > 0 && (
        <div class="stdui-grid-selection">
          <span>{selectedColumnKeys.size} columns selected</span>
          {queryButton('Clear columns', { [selectedColumnsParam]: null }, 'stdui-btn stdui-btn-sm stdui-btn-ghost')}
        </div>
      )}
      {cellSelectionEnabled && selectedCellKeys.size > 0 && (
        <div class="stdui-grid-selection">
          <span>{selectedCellKeys.size} cells selected</span>
          {queryButton('Clear cells', { [selectedCellsParam]: null }, 'stdui-btn stdui-btn-sm stdui-btn-ghost')}
        </div>
      )}
    </div>
  )

  return gridContent
}
