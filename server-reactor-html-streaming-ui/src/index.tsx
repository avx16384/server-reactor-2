/**
 * server-reactor-html-streaming-ui — Streaming UI components that use
 * useClientFunction from server-reactor-mix-html-streaming.
 *
 * These components extend the core UI with client-side interactivity:
 * - DataGrid: inline editing, row adding via useClientFunction
 * - Modal: drag-to-move via useClientFunction
 * - AnimationModel: patch animation model via useClientFunction
 *
 * Re-exports everything from server-reactor-html-stdui for convenience.
 * Also re-exports the streaming primitives (useClientFunction, TreeBuilder)
 * so consumers can depend on this package alone for streaming UI work.
 */

// Re-export everything from core stdui
export * from 'server-reactor-html-stdui'

// Re-export streaming primitives that streaming UI consumers commonly need
export { useClientFunction, TreeBuilder } from 'server-reactor-mix-html-streaming'

// Streaming-specific exports
export type {
  ColumnDef,
  DataGridProps,
  DataGridSelectionMode,
  DataGridDataType,
  DataGridEditorContext,
  DataGridEditorRenderer,
  DataGridCellMerge,
  DataGridSummaryKind,
} from './datagrid-types.js'
export {
  DataGridSelectionBits,
  createDataGridMouseTool,
  createQueryDataGridModel,
  dataGridSelectionFlags,
  emitDataGridWire,
  parseDataGridEncodedList,
  serializeDataGridEncodedList,
  useQueryDataGridModel,
  type DataGridModel,
  type DataGridPatch,
  type DataGridPatchValue,
  type DataGridMouseToolKind,
  type DataGridMouseToolModel,
  type DataGridWireEvent,
  type DataGridWireEventKind,
  type IDataGridMouseTool,
  type IDataGridWire,
  type QueryDataGridModelOptions,
  type UseQueryDataGridModelOptions,
} from './datagrid-model.js'
export { DataGrid, Table } from './datagrid.js'
export { Modal } from './modal.js'
export { useDefaultTreePatchMerge, usePatchMoveMerge } from './animation.js'
export {
  useDefaultTreePatchMergeModel,
  usePatchMoveMergeModel,
  type DefaultTreePatchMergeModel,
  type PatchMoveMergeModel,
} from './animation-model.js'

// ── Streaming types ──
export type {
  KanbanPriority,
  KanbanCard,
  KanbanColumn,
  KanbanBoardProps,
  SortableListItem,
  SortableListProps,
  SpreadsheetCellValue,
  SpreadsheetFormula,
  SpreadsheetProps,
  ChartSeriesPoint,
  ChartSeries,
  ChartAxisOptions,
  BarChartProps,
  LineChartProps,
  PieChartSlice,
  PieChartProps,
  DashboardWidgetSize,
  DashboardWidget,
  DashboardProps,
  RichTextEditorProps,
  MarkdownEditorProps,
  DragTreeNode,
  DragTreeViewProps,
  ColorPickerProps,
} from './streaming-types.js'

// ── Rich client-side components ──
export { KanbanBoard } from './kanban.js'
export { SortableList } from './sortable-list.js'
export { Spreadsheet } from './spreadsheet.js'
export { BarChart, LineChart, PieChart } from './charts.js'
export { Dashboard } from './dashboard.js'
export { RichTextEditor, MarkdownEditor, renderMarkdown } from './rich-editor.js'
export { DragTreeView } from './drag-treeview.js'
export { ColorPicker } from './color-picker.js'
