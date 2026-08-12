/**
 * Shared data for the complex DataGrid — GridState with selection modes,
 * highlighting, and mutation operations (add/remove/change/reorder).
 *
 * Moved here from the core benchmark (commit 22b7e5b) because the complex
 * DataGrid with __rc() calls belongs in the light-client benchmark, not the
 * core pure-render benchmark.
 */

export interface GridRow {
  id: number
  name: string
  email: string
  department: string
  role: string
  status: 'active' | 'inactive' | 'suspended'
  score: number
  revenue: number
  lastActive: string
  region: string
}

/** Column keys in default order */
export const GRID_COLUMNS: (keyof GridRow)[] = ['id', 'name', 'email', 'department', 'role', 'status', 'score', 'revenue', 'lastActive', 'region']

export const GRID_COLUMN_LABELS: Record<string, string> = {
  id: 'ID', name: 'Name', email: 'Email', department: 'Department',
  role: 'Role', status: 'Status', score: 'Score', revenue: 'Revenue',
  lastActive: 'Last Active', region: 'Region',
}

/** Generate initial 500 rows */
export function createGridRows(): GridRow[] {
  return Array.from({ length: 500 }, (_, i) => ({
    id: i + 1,
    name: `Employee ${i + 1}`,
    email: `emp${i + 1}@corp.com`,
    department: ['Engineering', 'Sales', 'Marketing', 'HR', 'Finance', 'Legal', 'Support', 'Product'][i % 8],
    role: ['Manager', 'Senior', 'Junior', 'Intern', 'Lead', 'Director'][i % 6],
    status: (['active', 'inactive', 'suspended'] as const)[i % 3],
    score: Math.round((50 + Math.random() * 50) * 10) / 10,
    revenue: Math.round((1000 + i * 47.3) * 100) / 100,
    lastActive: new Date(Date.now() - i * 86400000).toISOString().split('T')[0],
    region: ['NA', 'EU', 'APAC', 'LATAM', 'MEA'][i % 5],
  }))
}

/** Keep original rows for reference */
export const GRID_ROWS: GridRow[] = createGridRows()

/** Selection mode: cell (Excel-like), row, or column */
export type SelectionMode = 'cell' | 'row' | 'column'

export interface CellSelection {
  rowIdx: number
  colIdx: number
}

/** Mutable grid state — used by the complex DataGrid with useValue. */
export class GridState {
  rows: GridRow[]
  columns: (keyof GridRow)[]
  viewCount = 0
  nextId = 501
  /** Monotonic version counter — incremented on every mutation for cheap change detection */
  version = 0
  /** Selection mode: cell (Excel-like), row, or column */
  selectionMode: SelectionMode = 'cell'
  /** Currently selected cell (row index + column index) */
  selectedCell: CellSelection = { rowIdx: -1, colIdx: -1 }

  constructor() {
    this.rows = createGridRows()
    this.columns = [...GRID_COLUMNS]
  }

  get lastUpdated() { return new Date().toISOString() }

  /** Increment view counter */
  touch() { this.viewCount++; this.version++ }

  /** Set selection mode */
  setSelectionMode(mode: SelectionMode): void {
    this.selectionMode = mode
    this.version++
  }

  /** Select a cell (row index, column index) */
  selectCell(rowIdx: number, colIdx: number): void {
    this.selectedCell = { rowIdx, colIdx }
    this.version++
  }

  /** Clear selection */
  clearSelection(): void {
    this.selectedCell = { rowIdx: -1, colIdx: -1 }
    this.version++
  }

  /** Is a specific cell selected? (for cell mode) */
  isCellSelected(rowIdx: number, colIdx: number): boolean {
    if (this.selectedCell.rowIdx < 0) return false
    return this.selectionMode === 'cell'
      ? this.selectedCell.rowIdx === rowIdx && this.selectedCell.colIdx === colIdx
      : false
  }

  /** Is a specific row selected? (for row mode) */
  isRowSelected(rowIdx: number): boolean {
    if (this.selectedCell.rowIdx < 0) return false
    return this.selectionMode === 'row'
      ? this.selectedCell.rowIdx === rowIdx
      : false
  }

  /** Is a specific column selected? (for column mode) */
  isColumnSelected(colIdx: number): boolean {
    if (this.selectedCell.colIdx < 0) return false
    return this.selectionMode === 'column'
      ? this.selectedCell.colIdx === colIdx
      : false
  }

  /** Should a cell be highlighted? (active cell in cell mode, or cell in selected row/column) */
  isCellHighlighted(rowIdx: number, colIdx: number): boolean {
    // No selection at all when BOTH coordinates are -1 (e.g. a column header
    // click selects colIdx with rowIdx=-1 — that must still highlight cells).
    if (this.selectedCell.rowIdx < 0 && this.selectedCell.colIdx < 0) return false
    switch (this.selectionMode) {
      case 'cell': return this.selectedCell.rowIdx === rowIdx && this.selectedCell.colIdx === colIdx
      case 'row': return this.selectedCell.rowIdx === rowIdx
      case 'column': return this.selectedCell.colIdx === colIdx
    }
  }

  /** Should a row header be highlighted? (cell mode: active row, row mode: active row) */
  isRowHeaderHighlighted(rowIdx: number): boolean {
    if (this.selectedCell.rowIdx < 0) return false
    return this.selectionMode !== 'column' && this.selectedCell.rowIdx === rowIdx
  }

  /** Should a column header be highlighted? (cell mode: active col, column mode: active col) */
  isColHeaderHighlighted(colIdx: number): boolean {
    if (this.selectedCell.colIdx < 0) return false
    return this.selectionMode !== 'row' && this.selectedCell.colIdx === colIdx
  }

  /** Add a new row at the end */
  addRow(): GridRow {
    const row: GridRow = {
      id: this.nextId++,
      name: `Employee ${this.nextId - 1}`,
      email: `emp${this.nextId - 1}@corp.com`,
      department: ['Engineering', 'Sales', 'Marketing', 'HR', 'Finance', 'Legal', 'Support', 'Product'][this.nextId % 8],
      role: ['Manager', 'Senior', 'Junior', 'Intern', 'Lead', 'Director'][this.nextId % 6],
      status: 'active',
      score: Math.round((50 + Math.random() * 50) * 10) / 10,
      revenue: Math.round((1000 + this.nextId * 47.3) * 100) / 100,
      lastActive: new Date().toISOString().split('T')[0],
      region: ['NA', 'EU', 'APAC', 'LATAM', 'MEA'][this.nextId % 5],
    }
    this.rows.push(row)
    this.viewCount++
    this.version++
    return row
  }

  /** Remove the last row */
  removeRow(): boolean {
    if (this.rows.length === 0) return false
    this.rows.pop()!
    this.viewCount++
    this.version++
    return true
  }

  /** Change a cell value (score) on a random row */
  changeCell(rowIdx: number): GridRow | null {
    const row = this.rows[rowIdx % this.rows.length]
    if (!row) return null
    row.score = Math.round((50 + Math.random() * 50) * 10) / 10
    row.status = row.score > 80 ? 'active' : row.score > 40 ? 'inactive' : 'suspended'
    this.viewCount++
    this.version++
    return row
  }

  /** Reorder rows: swap two adjacent rows */
  reorderRows(idx: number): boolean {
    const i = idx % (this.rows.length - 1)
    if (i < 0 || i >= this.rows.length - 1) return false
    const tmp = this.rows[i]
    this.rows[i] = this.rows[i + 1]
    this.rows[i + 1] = tmp
    this.viewCount++
    this.version++
    return true
  }

  /** Reorder columns: swap two adjacent columns */
  reorderColumns(colIdx: number): boolean {
    const i = colIdx % (this.columns.length - 1)
    if (i < 0 || i >= this.columns.length - 1) return false
    const tmp = this.columns[i]
    this.columns[i] = this.columns[i + 1]
    this.columns[i + 1] = tmp
    this.viewCount++
    this.version++
    return true
  }

  /** Compute summary stats from current rows */
  getSummary() {
    const activeCount = this.rows.filter(r => r.status === 'active').length
    const inactiveCount = this.rows.filter(r => r.status === 'inactive').length
    const suspendedCount = this.rows.filter(r => r.status === 'suspended').length
    const avgScore = this.rows.length > 0 ? (this.rows.reduce((s, r) => s + r.score, 0) / this.rows.length).toFixed(1) : '0'
    const totalRevenue = `$${(this.rows.reduce((s, r) => s + r.revenue, 0) / 1000).toFixed(1)}K`
    return { activeCount, inactiveCount, suspendedCount, avgScore, totalRevenue }
  }
}
