/**
 * Shared DataGrid components — work identically on any renderer.
 *
 * Write once, run on standard renderer OR custom renderer.
 * Only use useRendererInfo when there's a genuine architectural reason to branch.
 */

import {
  useRequest,
  useValue,
  useMemo,
  useParameterizedEventHandler,
  $static,
  memo,
  type WriterNode,
} from 'server-reactor'
import { HtmlPage } from 'server-reactor-stdlib'
import { GRID_COLUMN_LABELS, GridState, type GridRow, type SelectionMode } from '../shared.js'

export function applyDataGridMutationFromRequest(grid: GridState, path: string, query: Record<string, string | undefined>): boolean {
  if (path.endsWith('/add-row')) {
    grid.addRow()
    return true
  }
  if (path.endsWith('/remove-row')) {
    grid.removeRow()
    return true
  }
  if (path.endsWith('/change-cell')) {
    grid.changeCell(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/reorder-rows')) {
    grid.reorderRows(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/reorder-cols')) {
    grid.reorderColumns(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/touch')) {
    grid.touch()
    return true
  }
  return false
}

// ── Static parts (cached across all requests) ──────────────────────────

export const GridCSS = $static('grid-css', () => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}.toolbar .info{color:#666;font-size:.85rem}.toolbar .info strong{color:#1a1a2e}.toolbar .sel-modes{display:flex;gap:.5rem}.toolbar .sel-modes button{padding:2px 10px;border:1px solid #ccc;border-radius:4px;background:#fff;cursor:pointer;font-size:.78rem}.toolbar .sel-modes button.active{background:#1a1a2e;color:#fff;border-color:#1a1a2e}.container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0;cursor:pointer;user-select:none}th.sel-col{background:#bbdefb;color:#1565c0}td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap;cursor:pointer}td.sel-cell{background:#1a1a2e;color:#fff;outline:2px solid #0d47a1;outline-offset:-2px}td.sel-row{background:#e3f2fd}td.sel-col-cell{background:#e3f2fd}tr:hover{background:#f0f4ff}tr.sel-row:hover{background:#bbdefb}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}.summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}.summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}.summary .card .lbl{color:#888;font-size:.75rem}.table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}`}</style>)

export const GridHeader = $static('grid-header', () => <div class="header"><h1>Employee DataGrid</h1><div>HR Dashboard</div></div>)

// ── Reusable sub-components ─────────────────────────────────────────────

type GridSelectHandler = (args?: any) => void | Promise<void>

export const SummaryCard = memo(({ value, label }: { value: string; label: string }) => (
  <div class="card"><div class="val">{value}</div><div class="lbl">{label}</div></div>
))

/** Render a single cell value as JSX with selection highlighting */
function GridCell({ row, col, rowIdx, colIdx, grid }: {
  row: GridRow; col: keyof GridRow; rowIdx: number; colIdx: number; grid: GridState
}): WriterNode {
  const isHighlighted = grid.isCellHighlighted(rowIdx, colIdx)
  const isCellSel = grid.selectionMode === 'cell' && isHighlighted
  const isRowSel = grid.selectionMode === 'row' && isHighlighted
  const isColSel = grid.selectionMode === 'column' && isHighlighted

  let cls = ''
  if (isCellSel) cls = 'sel-cell'
  else if (isRowSel) cls = 'sel-row'
  else if (isColSel) cls = 'sel-col-cell'

  if (col === 'status') {
    const badgeCls = row.status === 'active' ? 'badge-active' : row.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}><span class={`badge ${badgeCls}`}>{row.status}</span></td>
  }
  if (col === 'revenue') return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}>{`$${row.revenue.toFixed(2)}`}</td>
  return <td class={cls || undefined} data-r={rowIdx} data-c={colIdx}>{`${row[col]}`}</td>
}

/** Single row — memo'd so reorder only swaps position, not re-renders content */
export const GridRowComp = memo(({ row, cols, rowIdx, grid }: { row: GridRow; cols: (keyof GridRow)[]; rowIdx: number; grid: GridState }) => {
  const isRowSel = grid.isRowSelected(rowIdx)
  return (
    <tr class={isRowSel ? 'sel-row' : undefined}>
      {cols.map((c, ci) => <GridCell row={row} col={c} rowIdx={rowIdx} colIdx={ci} grid={grid} />)}
    </tr>
  )
})

// ── Page component (works on any renderer) ──────────────────────────────

/** DataGrid view — core-only row rendering via .map() */
export function DataGridPage(): WriterNode {
  const req = useRequest()
  const highlightRow = Number(req.query.highlight) || 0

  // Mutable grid state — useValue enables zero-copy in-place mutation
  const grid = useValue(() => new GridState())
  const requestMutatedGrid = applyDataGridMutationFromRequest(grid.value, req.path, req.query)

  // Read selection params from query
  const selRow = Number(req.query.selRow) || -1
  const selCol = Number(req.query.selCol) || -1
  const selMode = (req.query.selMode as SelectionMode) || 'cell'
  if (selRow >= 0 && selCol >= 0) {
    grid.value.selectCell(selRow, selCol)
  }
  if (grid.value.selectionMode !== selMode) {
    grid.value.setSelectionMode(selMode)
  }

  const handleSelect = useParameterizedEventHandler((args) => {
    if (!args) return
    grid.value.selectCell(Number(args?.rowIdx) || 0, Number(args?.colIdx) || 0)
    grid.value = grid.value
  }, [], {
    argExpr: `(function(t){var e=(event&&event.target&&event.target.closest('[data-r][data-c]'))||null;return e?{rowIdx:+e.getAttribute('data-r'),colIdx:+e.getAttribute('data-c')}:null})(this)`,
  })
  const handleMode = useParameterizedEventHandler((args) => {
    if (!args) return
    grid.value.setSelectionMode((args?.mode as SelectionMode) || 'cell')
    grid.value = grid.value
  }, [], {
    argExpr: `(function(t){var e=(event&&event.target&&event.target.closest('[data-mode]'))||null;return e?{mode:e.getAttribute('data-mode')}:null})(this)`,
  })

  // Core-only rendering: use .map() for row rendering.
  // View counter + timestamp (tiny mutation). Mutation routes already advance
  // the grid and then render the updated UI, so they do not need a second touch.
  if (!requestMutatedGrid) grid.value.touch()
  const lastUpdated = grid.value.lastUpdated

  // Summary computed from current state
  const summary = useMemo(() => grid.value.getSummary(), [grid.value.viewCount])

  // Render rows — core mechanism
  const rowTree = grid.value.rows.map((row, rowIdx) => <GridRowComp row={row} cols={grid.value.columns} rowIdx={rowIdx} grid={grid.value} />)

  // Column headers with selection highlighting
  const colHeaders = grid.value.columns.map((c, ci) => {
    const isColSel = grid.value.isColHeaderHighlighted(ci)
    return <th class={isColSel ? 'sel-col' : undefined} data-r="-1" data-c={ci}>{GRID_COLUMN_LABELS[c]}</th>
  })

  return (
    <HtmlPage title="DataGrid — Employee Dashboard">
      {GridCSS}
      {GridHeader}
      <div class="toolbar">
        <div class="info">Showing <strong>{grid.value.rows.length}</strong> employees · Views: <strong>{grid.value.viewCount}</strong> · Last updated: <strong>{lastUpdated}</strong> · Mode: <strong>{grid.value.selectionMode}</strong></div>
        <div class="sel-modes" onClick={handleMode}>
          <button class={grid.value.selectionMode === 'cell' ? 'active' : undefined} data-mode="cell">Cell</button>
          <button class={grid.value.selectionMode === 'row' ? 'active' : undefined} data-mode="row">Row</button>
          <button class={grid.value.selectionMode === 'column' ? 'active' : undefined} data-mode="column">Column</button>
        </div>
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
        <table onClick={handleSelect}>
          <thead><tr>{colHeaders}</tr></thead>
          <tbody>
            {rowTree}
          </tbody>
        </table>
        </div>
      </div>
    </HtmlPage>
  )
}
