/**
 * Streaming-only component types for server-reactor-html-streaming-ui.
 *
 * These types cover the heavy-client components built on useClientFunction
 * (Kanban, SortableList, Spreadsheet, charts, Dashboard, rich editors,
 * DragTreeView, ColorPicker). They use the `stdui-stream-` CSS prefix.
 */

import type { WriterNode } from 'server-reactor'

// ── Kanban ─────────────────────────────────────────────────────────────

export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent' | 'none'

export interface KanbanCard {
  id: string
  title: string
  description?: string
  priority?: KanbanPriority
  assignee?: string
  /** Optional label chips rendered on the card footer. */
  labels?: string[]
  /** Optional accent color (CSS color) used for the card border. */
  color?: string
}

export interface KanbanColumn {
  id: string
  title: string
  /** Optional accent color (CSS color) for the column header. */
  color?: string
  /** Maximum number of cards allowed in this column. */
  maxCards?: number
}

export interface KanbanBoardProps {
  columns: KanbanColumn[]
  cards: KanbanCard[]
  /** Fires whenever the user moves a card or edits it in the browser. */
  onChange?: (cards: KanbanCard[]) => void | Promise<void>
  /** Sidecar handler invoked when a card is moved between columns. */
  onCardMove?: (cardId: string, fromColumnId: string, toColumnId: string, toIndex: number) => void | Promise<void>
  /** Sidecar handler invoked when a card is edited inline. */
  onCardEdit?: (cardId: string, patch: Partial<KanbanCard>) => void | Promise<void>
  /** Sidecar handler invoked when a card is deleted. */
  onCardDelete?: (cardId: string) => void | Promise<void>
  /** Sidecar handler invoked when a new card is added to a column. */
  onCardAdd?: (columnId: string, card: KanbanCard) => void | Promise<void>
  /** Allow inline card editing (title, description, priority). Defaults to true. */
  editable?: boolean
  /** Allow card creation directly from the board. Defaults to true. */
  addable?: boolean
  /** Allow card deletion. Defaults to true. */
  deletable?: boolean
  /** Optional island path; defaults to `/stdui/stream/kanban/<key>`. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── SortableList ───────────────────────────────────────────────────────

export interface SortableListItem {
  id: string
  label: string
  /** Optional secondary text shown below the label. */
  description?: string
  /** Optional icon glyph/emoji rendered before the label. */
  icon?: string
}

export interface SortableListProps {
  items: SortableListItem[]
  /** Fires with the new item order whenever the user reorders. */
  onChange?: (items: SortableListItem[]) => void | Promise<void>
  /** Sidecar handler invoked when items are reordered. */
  onReorder?: (orderedIds: string[]) => void | Promise<void>
  /** Layout direction. Defaults to `vertical`. */
  orientation?: 'vertical' | 'horizontal'
  /** Disable drag interactions. */
  disabled?: boolean
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── Spreadsheet ────────────────────────────────────────────────────────

export type SpreadsheetCellValue = string | number | boolean | null

export type SpreadsheetFormula = (
  cells: Record<string, SpreadsheetCellValue>,
  resolve: (ref: string) => SpreadsheetCellValue,
) => SpreadsheetCellValue

export interface SpreadsheetProps {
  /** Initial cell values keyed by reference (e.g. `A1`, `B3`). */
  data?: Record<string, SpreadsheetCellValue>
  /** Number of rows in the grid. Defaults to 12. */
  rows?: number
  /** Number of columns in the grid. Defaults to 8. */
  columns?: number
  /** Sidecar handler invoked when a cell value is committed. */
  onCellChange?: (ref: string, value: SpreadsheetCellValue) => void | Promise<void>
  /** Show the formula bar above the grid. Defaults to true. */
  formulaBar?: boolean
  /** Show row/column headers (A,B,C... / 1,2,3...). Defaults to true. */
  headers?: boolean
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── Charts ─────────────────────────────────────────────────────────────

export interface ChartSeriesPoint {
  label: string
  value: number
}

export interface ChartSeries {
  name: string
  color?: string
  points: ChartSeriesPoint[]
}

export interface ChartAxisOptions {
  /** Show axis labels. Defaults to true. */
  labels?: boolean
  /** Show grid lines. Defaults to true. */
  grid?: boolean
  /** Custom axis title. */
  title?: string
}

export interface BarChartProps {
  series: ChartSeries[]
  /** Render bars horizontally instead of vertically. */
  horizontal?: boolean
  /** Stack multiple series on the same bar instead of grouping. */
  stacked?: boolean
  width?: number | string
  height?: number | string
  xAxis?: ChartAxisOptions
  yAxis?: ChartAxisOptions
  /** Show value tooltips on hover. Defaults to true. */
  tooltips?: boolean
  /** Show legend. Defaults to true when multiple series are provided. */
  legend?: boolean
  className?: string
}

export interface LineChartProps {
  series: ChartSeries[]
  /** Draw smooth Bezier curves between points. Defaults to true. */
  smooth?: boolean
  /** Show point markers. Defaults to true. */
  showPoints?: boolean
  /** Fill the area below the line. */
  area?: boolean
  width?: number | string
  height?: number | string
  xAxis?: ChartAxisOptions
  yAxis?: ChartAxisOptions
  tooltips?: boolean
  legend?: boolean
  className?: string
}

export interface PieChartSlice {
  label: string
  value: number
  color?: string
}

export interface PieChartProps {
  slices: PieChartSlice[]
  /** Render a donut (inner radius hole). Defaults to false. */
  donut?: boolean
  /** Inner radius ratio (0..1) for donut mode. Defaults to 0.55. */
  innerRadius?: number
  /** Show slice labels around the pie. Defaults to true. */
  labels?: boolean
  /** Show legend. Defaults to true. */
  legend?: boolean
  /** Show value tooltips on hover. Defaults to true. */
  tooltips?: boolean
  width?: number | string
  height?: number | string
  className?: string
}

// ── Dashboard ──────────────────────────────────────────────────────────

export type DashboardWidgetSize = 'small' | 'medium' | 'large'

export interface DashboardWidget {
  id: string
  title: string
  content: WriterNode
  size?: DashboardWidgetSize
  /** Optional accent color for the widget header. */
  color?: string
}

export interface DashboardProps {
  widgets: DashboardWidget[]
  /** Fires with the new widget order whenever the user reorders. */
  onChange?: (widgets: DashboardWidget[]) => void | Promise<void>
  /** Sidecar handler invoked when widgets are reordered. */
  onReorder?: (orderedIds: string[]) => void | Promise<void>
  /** Sidecar handler invoked when a widget is resized. */
  onResize?: (widgetId: string, size: DashboardWidgetSize) => void | Promise<void>
  /** Allow resizing. Defaults to true. */
  resizable?: boolean
  /** Number of columns in the responsive grid (1..12). Defaults to 4. */
  columns?: number
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── Rich editors ───────────────────────────────────────────────────────

export interface RichTextEditorProps {
  /** Initial HTML content for the editor. */
  value?: string
  /** Placeholder shown when the editor is empty. */
  placeholder?: string
  /** Sidecar handler invoked when the user blurs the editor. */
  onChange?: (html: string) => void | Promise<void>
  /** Show the formatting toolbar. Defaults to true. */
  toolbar?: boolean
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

export interface MarkdownEditorProps {
  /** Initial markdown source. */
  value?: string
  /** Placeholder shown in the textarea. */
  placeholder?: string
  /** Sidecar handler invoked on input. */
  onChange?: (markdown: string) => void | Promise<void>
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── DragTreeView ───────────────────────────────────────────────────────

export interface DragTreeNode {
  id: string
  label: string
  /** Optional icon glyph/emoji. */
  icon?: string
  /** Optional secondary text shown after the label. */
  meta?: string
  /** Child nodes. */
  children?: DragTreeNode[]
  /** Default expanded state. */
  expanded?: boolean
  /** Disable drag for this node. */
  locked?: boolean
}

export interface DragTreeViewProps {
  nodes: DragTreeNode[]
  /** Fires whenever the tree structure changes. */
  onChange?: (nodes: DragTreeNode[]) => void | Promise<void>
  /** Sidecar handler invoked when a node is moved. */
  onMove?: (nodeId: string, newParentId: string | null, newIndex: number) => void | Promise<void>
  /** Allow nesting (reparenting) via drag. Defaults to true. */
  nesting?: boolean
  /** Allow reordering within the same parent. Defaults to true. */
  reordering?: boolean
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}

// ── ColorPicker ────────────────────────────────────────────────────────

export interface ColorPickerProps {
  /** Initial color as a hex string (#RRGGBB). */
  value?: string
  /** Sidecar handler invoked on every change. */
  onChange?: (hex: string) => void | Promise<void>
  /** Show preset swatches. Defaults to true. */
  presets?: boolean
  /** Custom preset colors. */
  presetColors?: string[]
  /** Show RGB sliders. Defaults to true. */
  rgb?: boolean
  /** Show hex input. Defaults to true. */
  hex?: boolean
  /** Optional island path. */
  islandPath?: string
  /** Disable island wrapping. */
  island?: boolean
  /** Query key suffix used to namespace state when persisted to query. */
  queryKey?: string
  className?: string
}
