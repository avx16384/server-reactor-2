/** @jsxImportSource server-reactor */
/**
 * Complex DataGrid — light-client benchmark edition.
 *
 * Moved here from the core benchmark (commit 22b7e5b). The complex DataGrid
 * demonstrates query-driven partial refresh with GridState and selection modes
 * (cell/row/column) — all light-client features that don't belong in the core
 * pure-render benchmark.
 *
 * The __rc.patch() calls are hand-written in the HTML (onclick="__rc.patch({...},
 * '/bench/complex-grid')"). The light-client runtime updates the URL query
 * params and GETs the island; the server re-renders the island fragment with
 * the new query applied.
 */

import {
  useRequest, useIsland, $static, memo,
  type WriterNode,
} from 'server-reactor'
import { HtmlPage, Partial } from 'server-reactor-stdlib'
import { getClientRuntimeScripts } from 'server-reactor-light-client'
import { GRID_COLUMN_LABELS, GridState, type GridRow, type SelectionMode } from '../shared.js'

// ── Static parts (cached across all requests) ──────────────────────────

export const GridCSS = $static('grid-css', () => <style>{`body{font-family:sans-serif;margin:0;background:#f8f9fa}.header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.3rem}.toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}.toolbar .info{color:#666;font-size:.85rem}.toolbar .info strong{color:#1a1a2e}.toolbar .sel-modes{display:flex;gap:.5rem}.toolbar .sel-modes button{padding:2px 10px;border:1px solid #ccc;border-radius:4px;background:#fff;cursor:pointer;font-size:.78rem}.toolbar .sel-modes button.active{background:#1a1a2e;color:#fff;border-color:#1a1a2e}.container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0;cursor:pointer;user-select:none}th.sel-col{background:#bbdefb;color:#1565c0}td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap;cursor:pointer}td.sel-cell{background:#1a1a2e;color:#fff;outline:2px solid #0d47a1;outline-offset:-2px}td.sel-row{background:#e3f2fd}td.sel-col-cell{background:#e3f2fd}tr:hover{background:#f0f4ff}tr.sel-row:hover{background:#bbdefb}.badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}.badge-active{background:#e8f5e9;color:#2e7d32}.badge-inactive{background:#f5f5f5;color:#999}.badge-suspended{background:#ffebee;color:#c62828}.summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}.summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}.summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}.summary .card .lbl{color:#888;font-size:.75rem}.table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}.bench-back{display:block;max-width:1400px;margin:0 auto;padding:0 1rem 1rem}.bench-back a{color:#174ea6}`}</style>)

export const GridHeader = $static('grid-header', () => <div class="header"><h1>Employee DataGrid</h1><div>HR Dashboard · Light Client</div></div>)

// ── Reusable sub-components ─────────────────────────────────────────────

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

  // __rc.patch updates the selRow/selCol query params and refreshes the grid
  // island — the light-client runtime applies the new query to the URL and the
  // server re-renders this partial with the selection applied.
  const selectCall = `__rc.patch({selRow:${rowIdx},selCol:${colIdx}}, '/bench/complex-grid')`
  if (col === 'status') {
    const badgeCls = row.status === 'active' ? 'badge-active' : row.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return <td class={cls || undefined} onclick={selectCall}><span class={`badge ${badgeCls}`}>{row.status}</span></td>
  }
  if (col === 'revenue') return <td class={cls || undefined} onclick={selectCall}>{`$${row.revenue.toFixed(2)}`}</td>
  return <td class={cls || undefined} onclick={selectCall}>{`${row[col]}`}</td>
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

// ── Page component ──────────────────────────────────────────────────────

/** Render counter — module-level so it survives island partial re-renders. */
let complexGridViewCount = 0

/**
 * Complex DataGrid view — selection modes + query-driven state.
 *
 * The grid region is a Partial island (/bench/complex-grid). Mode buttons and
 * cells call __rc.patch({...}, '/bench/complex-grid'): the light-client runtime
 * updates the URL query params and the server re-renders ONLY this island with
 * the new query, so mode switching / cell selection work without a full reload.
 * All grid state (mode + selected cell) is derived from query params.
 *
 * NOTE: the island path must differ from the page path (/complex-grid) — a
 * registered island path is intercepted by the http-adapter to return island
 * HTML, so if it collided with the page route the full page (with the light
 * client runtime scripts) would never be served.
 */
export function DataGridPage({ centerId }: { centerId: string }): WriterNode {
  return (
    <HtmlPage title="Complex DataGrid — Employee Dashboard">
      {GridCSS}
      {GridHeader}
      <ComplexGridIsland />
      <p class="bench-back"><a href="/">← Back to home</a></p>
      {getClientRuntimeScripts(centerId, { sidecar: true })}
    </HtmlPage>
  )
}

function ComplexGridIsland(): WriterNode {
  const partialPath = '/bench/complex-grid'
  useIsland(partialPath, { render: () => <ComplexGridBody /> })
  return (
    <Partial path={partialPath}>
      <ComplexGridBody />
    </Partial>
  )
}

function ComplexGridBody(): WriterNode {
  const req = useRequest()

  // Read selection params from query (mode buttons / cells patch these).
  // NOTE: 0 is a valid row/col index — use an explicit presence check, not
  // `Number(x) || -1`, which would collapse selRow=0/selCol=0 into "no selection".
  const selRowRaw = req.query.selRow
  const selColRaw = req.query.selCol
  const selRow = selRowRaw !== undefined && selRowRaw !== '' ? Number(selRowRaw) : -1
  const selCol = selColRaw !== undefined && selColRaw !== '' ? Number(selColRaw) : -1
  const selMode = (req.query.selMode as SelectionMode) || 'cell'

  // Grid state is a pure function of the query — fresh instance per render so
  // the island partial re-render never depends on captured props/hooks.
  const grid = new GridState()
  grid.setSelectionMode(selMode)
  // Column-header clicks set selRow=-1 with a real selCol — allow selection when
  // either coordinate is valid so column mode can highlight via header clicks.
  if (selRow >= 0 || selCol >= 0) grid.selectCell(selRow, selCol)
  complexGridViewCount++

  // Summary computed from current state
  const summary = grid.getSummary()

  // Direct row mapping — core WriterNode, no intermediate tree needed
  const rowTree = grid.rows.map((row, i) =>
    <GridRowComp row={row} cols={grid.columns} rowIdx={i} grid={grid} />
  )

  // Column headers with selection highlighting
  const colHeaders = grid.columns.map((c, ci) => {
    const isColSel = grid.isColHeaderHighlighted(ci)
    return <th class={isColSel ? 'sel-col' : undefined} onclick={`__rc.patch({selRow:-1,selCol:${ci}}, '/bench/complex-grid')`}>{GRID_COLUMN_LABELS[c]}</th>
  })

  return (
    <div>
      <div class="toolbar">
        <div class="info">Showing <strong>{grid.rows.length}</strong> employees · Views: <strong>{complexGridViewCount}</strong> · Last updated: <strong>{grid.lastUpdated}</strong> · Mode: <strong>{grid.selectionMode}</strong></div>
        <div class="sel-modes">
          <button class={grid.selectionMode === 'cell' ? 'active' : undefined} onclick="__rc.patch({selMode:'cell'}, '/bench/complex-grid')">Cell</button>
          <button class={grid.selectionMode === 'row' ? 'active' : undefined} onclick="__rc.patch({selMode:'row'}, '/bench/complex-grid')">Row</button>
          <button class={grid.selectionMode === 'column' ? 'active' : undefined} onclick="__rc.patch({selMode:'column'}, '/bench/complex-grid')">Column</button>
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
        <table>
          <thead><tr>{colHeaders}</tr></thead>
          <tbody>
            {rowTree}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  )
}
