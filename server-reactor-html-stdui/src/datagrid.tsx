/**
 * Simple DataGrid — server-rendered table with sorting, pagination, and
 * filtering via query params. No client-side JavaScript.
 *
 * This is the core/light-client version for MPA (Multi-Page Application)
 * style apps with partial refresh. The streaming-ui package has a more
 * complex DataGrid with inline editing, selection, and patch merge.
 */

import {
  useIsland,
  useServerEventHandler,
  useSimpleRequest,
  type WriterNode,
} from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { DataGridProps } from './types.js'
import { useSimpleDataGridModel } from './datagrid-model.js'

type DataGridBodyProps<T = any> = DataGridProps<T> & { __partialPath: string }

function DataGridBody<T = any>(props: DataGridBodyProps<T>): WriterNode {
  const model = useSimpleDataGridModel<T>({
    columns: props.columns,
    data: props.data,
    pageSize: props.pageSize,
    rowKey: props.rowKey,
    queryKey: props.queryKey,
  })

  const bordered = props.bordered ? ' stdui-grid-bordered' : ''
  const striped = props.striped ? ' stdui-grid-striped' : ''
  const hover = props.hover !== false ? ' stdui-grid-hover' : ''
  const tableClass = `stdui-grid-table${bordered}${striped}${hover}`

  // Partial path argument for __rc.patch() — ensures the runtime knows which
  // DOM element to refresh even on initial page load (before any server
  // response has populated __rc_state.partials).
  const pp = props.__partialPath ? `, '${props.__partialPath}'` : ''

  // ── Selection mode (light-client: query-backed via __rc.patch) ──
  const req = useSimpleRequest()
  const ns = props.queryKey || ''
  const p = (suffix: string) => ns ? `${ns}_${suffix}` : suffix
  const selModeParam = p(props.selectionModeParam || 'selMode')
  const selRowParam = p(props.selectionParam || 'selected')
  const selectionModes = props.selectionModes || (props.selectable ? ['row'] : undefined)
  const querySelMode = selectionModes && selectionModes.length > 0
    ? (() => {
        const qv = String(req.query[selModeParam] || '')
        return (selectionModes as string[]).includes(qv) ? qv : selectionModes[0]
      })()
    : undefined
  const activeSelectionMode = querySelMode || (props.selectable ? 'row' : undefined)
  const rowSelectionEnabled = activeSelectionMode === 'row'
  const cellSelectionEnabled = activeSelectionMode === 'cell'
  // Selected row keys from query param (comma-separated)
  const selectedRowKeys = new Set(
    String(req.query[selRowParam] || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  )
  // Selected cell from query param (format: rowKey:colKey)
  const selCellParam = p('selCell')
  const selCellRaw = String(req.query[selCellParam] || '')
  const selectedCell = selCellRaw ? selCellRaw.split(':') : null

  // ── Sort handler ──
  const sortHandler = useServerEventHandler(() => {
    // The handler is triggered by the sidecar; the actual sort key is in query params.
    // The model reads query params and applies sorting server-side.
    // The query patch is done by the button's onclick handler via useTriggerQueryPatch.
  })

  return (
    <div class={`stdui-grid${props.className ? ' ' + props.className : ''}`}>
      {props.title ? <div class="stdui-grid-title">{props.title}</div> : null}

      {/* Selection mode toolbar — light-client: __rc.patch changes the query param, triggering partial refresh */}
      {selectionModes && selectionModes.length > 1 ? (
        <div class="stdui-grid-toolbar">
          <div class="stdui-grid-tools">
            <span class="stdui-grid-mode-options">
              {selectionModes.map(mode => (
                <button
                  type="button"
                  class={`stdui-btn stdui-btn-xs${activeSelectionMode === mode ? ' stdui-btn-active' : ' stdui-btn-ghost'}`}
                  onclick={`__rc.patch({${selModeParam}: ${mode === selectionModes[0] ? 'null' : `'${mode}'`}, ${selRowParam}: null, ${selCellParam}: null}${pp})`}
                >{mode}</button>
              ))}
              {selectedRowKeys.size > 0 || selectedCell ? (
                <button
                  type="button"
                  class="stdui-btn stdui-btn-xs stdui-btn-ghost"
                  onclick={`__rc.patch({${selRowParam}: null, ${selCellParam}: null}${pp})`}
                >Clear selection</button>
              ) : null}
            </span>
          </div>
        </div>
      ) : null}

      {/* Filter form */}
      {model.columns.some((c) => c.filterable) ? (
        <div class="stdui-grid-filters">
          {model.columns.filter((c) => c.filterable).map((col) => (
            <input
              type="text"
              class="stdui-grid-filter-input"
              placeholder={`Filter ${col.label}…`}
              value={model.filters[col.key] || ''}
              name={`filter_${col.key}`}
              onchange={`__rc.patch({${props.queryKey ? "'" + props.queryKey + "_filter_" + col.key + "'" : "'filter_" + col.key + "'"}: this.value, ${props.queryKey ? "'" + props.queryKey + "_page'" : "'page'"}: '1'}${pp})`}
            />
          ))}
          <button
            type="button"
            class="stdui-grid-filter-reset"
            onclick={`__rc.patch({${model.columns.filter((c) => c.filterable).map((c) => `${props.queryKey ? "'" + props.queryKey + "_filter_" + c.key + "'" : "'filter_" + c.key + "'"}`).join(': null,')}: null, ${props.queryKey ? "'" + props.queryKey + "_page'" : "'page'"}: '1'}${pp})`}
          >Clear</button>
        </div>
      ) : null}

      {/* Table */}
      <div class="stdui-grid-scroll" style={props.maxHeight ? `max-height:${props.maxHeight}` : undefined}>
        <table class={tableClass}>
          <thead class={props.stickyHeader ? 'stdui-grid-sticky-header' : undefined}>
            <tr>
              {model.columns.map((col) => {
                const isSorted = model.sortKey === col.key
                const arrow = isSorted ? (model.sortDir === 'asc' ? ' ▲' : ' ▼') : ''
                const clickable = col.sortable
                const sortParam = props.queryKey ? `${props.queryKey}_sort` : 'sort'
                const dirParam = props.queryKey ? `${props.queryKey}_dir` : 'dir'
                const pageParam = props.queryKey ? `${props.queryKey}_page` : 'page'
                const newDir = isSorted && model.sortDir === 'asc' ? 'desc' : 'asc'
                return (
                  <th
                    class={`stdui-grid-th${col.align ? ' stdui-grid-align-' + col.align : ''}${col.headerClassName ? ' ' + col.headerClassName : ''}`}
                    style={col.width ? `width:${col.width}` : undefined}
                    onclick={clickable ? `__rc.patch({${sortParam}: '${col.key}', ${dirParam}: '${newDir}', ${pageParam}: '1'}${pp})` : undefined}
                    role={clickable ? 'button' : undefined}
                  >
                    {col.label}{clickable ? <span class="stdui-grid-sort-arrow">{arrow}</span> : null}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {model.pageRows.length === 0 ? (
              <tr><td colspan={model.columns.length} class="stdui-grid-empty">{props.emptyMessage || 'No data'}</td></tr>
            ) : (
              model.pageRows.map((row, i) => {
                const rowKeyVal = String((row as any)[model.rowKey] ?? i)
                const isRowSelected = rowSelectionEnabled && selectedRowKeys.has(rowKeyVal)
                const rowClickHandler = rowSelectionEnabled
                  ? `__rc.patch({${selRowParam}: '${rowKeyVal}'}${pp})`
                  : undefined
                return (
                  <tr class={`stdui-grid-tr${isRowSelected ? ' stdui-grid-tr-selected' : ''}`} data-row-key={rowKeyVal} onclick={rowClickHandler}>
                    {model.columns.map((col) => {
                      const value = (row as any)[col.key]
                      const cellClass = typeof col.cellClassName === 'function'
                        ? col.cellClassName(value, row)
                        : col.cellClassName
                      const isCellSelected = cellSelectionEnabled
                        && selectedCell
                        && selectedCell[0] === rowKeyVal
                        && selectedCell[1] === col.key
                      const cellClickHandler = cellSelectionEnabled
                        ? `__rc.patch({${selCellParam}: '${rowKeyVal}:${col.key}'}${pp})`
                        : undefined
                      return (
                        <td
                          class={`stdui-grid-td${col.align ? ' stdui-grid-align-' + col.align : ''}${col.nowrap ? ' stdui-grid-nowrap' : ''}${cellClass ? ' ' + cellClass : ''}${isCellSelected ? ' stdui-grid-td-selected' : ''}`}
                          onclick={cellClickHandler}
                        >
                          {col.render ? col.render(value, row) : (value !== undefined && value !== null ? String(value) : '')}
                        </td>
                      )
                    })}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {model.totalPages > 1 ? (
        <div class="stdui-grid-pager">
          <span class="stdui-grid-pager-info">
            {model.startIdx + 1}–{model.endIdx} of {model.totalRows}
          </span>
          <button
            type="button"
            class="stdui-grid-pager-btn"
            disabled={model.currentPage <= 1}
            onclick={model.currentPage > 1 ? `__rc.patch({${props.queryKey ? "'" + props.queryKey + "_page'" : "'page'"}: '${model.currentPage - 1}'}${pp})` : undefined}
          >Prev</button>
          <span class="stdui-grid-pager-current">Page {model.currentPage} / {model.totalPages}</span>
          <button
            type="button"
            class="stdui-grid-pager-btn"
            disabled={model.currentPage >= model.totalPages}
            onclick={model.currentPage < model.totalPages ? `__rc.patch({${props.queryKey ? "'" + props.queryKey + "_page'" : "'page'"}: '${model.currentPage + 1}'}${pp})` : undefined}
          >Next</button>
        </div>
      ) : null}

      {/* Page size selector */}
      {props.pageSizeOptions && props.pageSizeOptions.length > 0 ? (
        <div class="stdui-grid-page-size">
          <span>Rows per page:</span>
          <select
            onchange={`__rc.patch({${props.queryKey ? "'" + props.queryKey + "_size'" : "'size'"}: this.value, ${props.queryKey ? "'" + props.queryKey + "_page'" : "'page'"}: '1'}${pp})`}
          >
            {props.pageSizeOptions.map((size) => (
              <option value={String(size)} selected={size === model.pageSize}>{size}</option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  )
}

/** Simple server-rendered DataGrid with sorting, pagination, and filtering. */
export function DataGrid<T = any>(props: DataGridProps<T>): WriterNode {
  const useIslandFlag = props.island !== false
  const partialPath = useIslandFlag
    ? (props.islandPath || `/stdui/grid/${encodeURIComponent(props.queryKey || props.title || 'data')}`)
    : ''

  if (partialPath) {
    useIsland(partialPath, {
      render: () => <DataGridBody {...props} __partialPath={partialPath} />,
    })
    return (
      <Partial path={partialPath}>
        <DataGridBody {...props} __partialPath={partialPath} />
      </Partial>
    )
  }

  return <DataGridBody {...props} __partialPath="" />
}
