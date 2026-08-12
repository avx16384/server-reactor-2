/**
 * DataGrid-related types for server-reactor-html-streaming-ui.
 *
 * These types extend the simple DataGrid types from core stdui with
 * heavy-client features (inline editing, selection, patch merge, etc.).
 * The streaming-ui's explicit exports shadow the core re-exports.
 */

import type { WriterNode } from 'server-reactor'
import type { DataGridModel } from './datagrid-model.js'
import type {
  ColumnDef as CoreColumnDef,
  DataGridProps as CoreDataGridProps,
} from 'server-reactor-html-stdui'

// ── DataGrid Types ─────────────────────────────────────────────────────

export type DataGridSummaryKind = 'count' | 'sum' | 'avg' | 'min' | 'max'
export type DataGridSelectionMode = 'row' | 'column' | 'cell'
export type DataGridDataType = 'string' | 'number' | 'boolean' | 'date' | 'select' | 'custom'
export type DataGridEditorContext<T = any> = {
  id: string
  value: any
  row: T
  column: ColumnDef<T>
  dataType: DataGridDataType
}
export type DataGridEditorRenderer<T = any> = (ctx: DataGridEditorContext<T>) => WriterNode
export interface DataGridCellMerge<T = any> {
  /** Row key where the merged cell starts. */
  rowKey: string | number
  /** Column key where the merged cell starts. */
  columnKey: string
  /** Number of visible body rows covered by this cell. Defaults to 1. */
  rowSpan?: number
  /** Number of visible columns covered by this cell. Defaults to 1. */
  colSpan?: number
  /** Optional merged-cell renderer. Defaults to the origin cell renderer/value. */
  render?: (value: any, row: T, column: ColumnDef<T>) => WriterNode
  /** Extra class for the origin merged cell. */
  className?: string
  /** Extra inline style for the origin merged cell. */
  style?: Record<string, string>
}

export interface ColumnDef<T = any> extends CoreColumnDef<T> {
  /** Minimum column width (CSS) */
  minWidth?: string
  /** Maximum column width (CSS) */
  maxWidth?: string
  /** Is this column editable inline? */
  editable?: boolean
  /** Data type used by built-in editors. Defaults to string/text. Use custom with editRender for complex values. */
  dataType?: DataGridDataType
  /** Input type for inline editing (default: text) */
  editType?: 'text' | 'number' | 'select' | 'checkbox'
  /** Options for select editType */
  editOptions?: { value: string; label: string }[]
  /** Custom inline editor. Render an input/select/textarea with the provided id so DataGrid can save it through the sidecar edit handler. */
  editRender?: DataGridEditorRenderer<T>
  /** Freeze this column while horizontally scrolling */
  fixed?: 'left' | 'right'
  /** Allow long cell content to wrap */
  wrap?: boolean
  /** Summary cell renderer/kind for the optional DataGrid summary row */
  summary?: DataGridSummaryKind | ((rows: T[], pageRows: T[], column: ColumnDef<T>) => any)
}

export interface DataGridProps<T = any> extends Omit<CoreDataGridProps<T>, 'selectionModes' | 'selectionModeParam'> {
  /** Column definitions (overrides core to use the extended ColumnDef with heavy-client fields). */
  columns: ColumnDef<T>[]
  /** State model implementation. Defaults to the query-backed server model; custom models may store in cookie/client/server state. */
  model?: DataGridModel
  /** Visual/behavior preset. "excel" keeps worksheet defaults; "table" renders a calmer table surface. */
  preset?: 'excel' | 'table'
  /** Callback for inline cell edits (sidecar mechanism, NOT form POST) */
  onEdit?: (key: any, field: string, value: any) => void
  /** Callback for row deletion (sidecar mechanism, NOT form POST) */
  onDelete?: (key: any) => void
  /** Callback for adding a new row (sidecar mechanism, NOT form POST) */
  onAdd?: (row: Record<string, any>) => void
  /** Data type to editor mapping used when a column does not provide editRender. */
  editorMapping?: Partial<Record<DataGridDataType, DataGridEditorRenderer<T>>>
  /** Show row selection checkboxes? */
  selectable?: boolean
  /** Selection modes. Number uses bit flags: row=1, column=2, cell=4. Array form is also accepted. */
  selectionMode?: number | DataGridSelectionMode[]
  /** Selection modes available for runtime switching via the toolbar. When provided, toolbar mode-switching buttons are shown. (Includes 'column' — heavy-client only.) */
  selectionModes?: DataGridSelectionMode[]
  /** Query key suffix for the active selection mode. Defaults to selMode. */
  selectionModeParam?: string
  /** Show a spreadsheet-style row number gutter */
  rowNumbers?: boolean
  /** Show spreadsheet-style column letters above each header label */
  columnLetters?: boolean
  /** Show a worksheet-style status toolbar with query-backed reset buttons */
  toolbar?: boolean
  /** Show a query-backed global quick filter input */
  quickFilter?: boolean
  /** Placeholder for the global quick filter */
  quickFilterPlaceholder?: string
  /** Columns searched by the global quick filter. Defaults to visible columns. */
  quickFilterColumns?: true | string[]
  /** Show query-backed column order controls in the toolbar */
  columnOrdering?: boolean
  /** Show query-backed column visibility controls in the toolbar */
  columnChooser?: boolean
  /** Columns that may be hidden by the column chooser. Defaults to all non-fixed columns. */
  hideableColumns?: true | string[]
  /** Initial visible columns when no query value exists. Defaults to all columns. */
  defaultVisibleColumns?: string[]
  /** Show a spreadsheet-style footer summary row */
  summaryRow?: boolean
  /** Source rows used by built-in column summaries. Defaults to filtered rows. */
  summaryScope?: 'filtered' | 'page' | 'all'
  /** Track the active cell/current row in query state and highlight it */
  activeCell?: boolean
  /** Query key suffix for active cell state. Defaults to activeCell. */
  activeCellParam?: string
  /** Called when the active cell changes through the sidecar query mechanism. */
  onActiveCellChange?: (cell: { rowKey: string; columnKey: string } | null) => void | Promise<void>
  /** Query key suffix for selected row ids. Defaults to selected. */
  selectionParam?: string
  /** Called when selectable row ids change through the sidecar query mechanism. */
  onSelectionChange?: (keys: string[]) => void | Promise<void>
  /** Called when selected column ids change through the sidecar query mechanism. */
  onColumnSelectionChange?: (keys: string[]) => void | Promise<void>
  /** Called when selected cell ids change through the sidecar query mechanism. */
  onCellSelectionChange?: (keys: string[]) => void | Promise<void>
  /** Show query-backed expandable detail rows */
  expandableRows?: boolean
  /** Query key suffix for expanded row ids. Defaults to expanded. */
  expandedParam?: string
  /** Render the expanded detail content for a row */
  renderExpandedRow?: (row: T) => WriterNode
  /** Called when expanded row ids change through the sidecar query mechanism. */
  onExpandedChange?: (keys: string[]) => void | Promise<void>
  /** Show add-new-row form? */
  addable?: boolean
  /** Query key suffix for the active mouse tool. Defaults to tool. */
  mouseToolParam?: string
  /** Visual density */
  density?: 'compact' | 'normal' | 'comfortable'
  /** Query-backed density choices shown in the toolbar */
  densityOptions?: ('compact' | 'normal' | 'comfortable')[]
  /** CSS table-layout mode */
  tableLayout?: 'auto' | 'fixed'
  /** Fallback CSS width for columns without width/minWidth. Used for stable fixed-column offsets. */
  defaultColumnWidth?: string
  /** Default body row height. Also drives fixed-row sticky offsets. */
  defaultRowHeight?: string
  /** Default header height. Also drives fixed-row sticky offsets. */
  defaultHeaderHeight?: string
  /** Per-column width overrides keyed by column key. */
  columnWidths?: Record<string, string>
  /** Per-row height overrides keyed by row id. */
  rowHeights?: Record<string, string>
  /** Spreadsheet-style merged cells. Covered cells are not rendered. */
  cellMerges?: DataGridCellMerge<T>[]
  /** Freeze the first N columns on the left */
  fixedLeftColumns?: number
  /** Freeze the last N columns on the right */
  fixedRightColumns?: number
  /** Keep the first N visible body rows fixed while vertically scrolling */
  fixedTopRows?: number
  /** Keep the last N visible body rows fixed while vertically scrolling */
  fixedBottomRows?: number
}
