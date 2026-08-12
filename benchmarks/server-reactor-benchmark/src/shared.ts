/**
 * Shared benchmark data — same dataset for all three frameworks.
 */

export interface User {
  id: number
  name: string
  email: string
  role: string
  active: boolean
}

const BENCHMARK_TIME_BASE = Date.UTC(2026, 0, 1, 12, 0, 0)

// 100 users for list rendering benchmark
export const USERS: User[] = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  name: `User ${i + 1}`,
  email: `user${i + 1}@example.com`,
  role: ['admin', 'editor', 'viewer'][i % 3],
  active: i % 5 !== 0,
}))

// Products for dashboard benchmark
export interface Product {
  id: number
  name: string
  category: string
  price: number
  stock: number
  rating: number
}

export const PRODUCTS: Product[] = Array.from({ length: 200 }, (_, i) => ({
  id: i + 1,
  name: `Product ${i + 1}`,
  category: ['Electronics', 'Books', 'Clothing', 'Food', 'Tools'][i % 5],
  price: Math.round((9.99 + i * 2.37) * 100) / 100,
  stock: i % 7 === 0 ? 0 : (i * 31 + 17) % 100,
  rating: Math.round((3 + ((i * 13) % 21) / 10) * 10) / 10,
}))

// Orders for dashboard benchmark
export interface Order {
  id: number
  userId: number
  productId: number
  quantity: number
  total: number
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  date: string
}

export const ORDERS: Order[] = Array.from({ length: 500 }, (_, i) => ({
  id: 1000 + i,
  userId: (i % 100) + 1,
  productId: (i % 200) + 1,
  quantity: 1 + (i % 5),
  total: Math.round((10 + i * 3.5) * 100) / 100,
  status: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'][i % 5] as Order['status'],
  date: new Date(BENCHMARK_TIME_BASE - i * 3600000).toISOString().split('T')[0],
}))

// Metrics for dashboard
export const METRICS = {
  revenue: 128475.50,
  orders: 3842,
  customers: 1247,
  avgOrderValue: 33.44,
  topCategories: ['Electronics', 'Books', 'Clothing'],
  conversionRate: 0.037,
}

// ── Complex in-memory state benchmark ─────────────────────────────────

export interface LedgerAccount {
  id: string
  region: string
  tier: string
  balance: number
  version: number
}

export interface LedgerEvent {
  id: number
  from: string
  to: string
  amount: number
  region: string
  balanceFrom: number
  balanceTo: number
}

export class ComplexMemoryState {
  accounts = new Map<string, LedgerAccount>()
  events: LedgerEvent[] = []
  totalsByRegion = new Map<string, number>()
  version = 0

  constructor(readonly label: string) {
    const regions = ['NA', 'EU', 'APAC', 'LATAM', 'MEA']
    const tiers = ['free', 'pro', 'enterprise']
    for (let i = 0; i < 240; i++) {
      const region = regions[i % regions.length]
      const account: LedgerAccount = {
        id: `acct-${i + 1}`,
        region,
        tier: tiers[i % tiers.length],
        balance: 1_000 + i * 17.5,
        version: 0,
      }
      this.accounts.set(account.id, account)
      this.totalsByRegion.set(region, (this.totalsByRegion.get(region) || 0) + account.balance)
    }
  }

  summary(region = 'NA') {
    let active = 0
    let balance = 0
    const top: LedgerAccount[] = []
    for (const account of this.accounts.values()) {
      if (account.region !== region) continue
      active++
      balance += account.balance
      top.push(account)
    }
    top.sort((a, b) => b.balance - a.balance)
    return {
      label: this.label,
      version: this.version,
      accountCount: this.accounts.size,
      region,
      active,
      balance: Math.round(balance * 100) / 100,
      indexedBalance: Math.round((this.totalsByRegion.get(region) || 0) * 100) / 100,
      recent: this.events.slice(-8),
      top: top.slice(0, 8).map(account => ({
        id: account.id,
        balance: Math.round(account.balance * 100) / 100,
        tier: account.tier,
        version: account.version,
      })),
    }
  }

  transfer(input: { from?: string; to?: string; amount?: number; region?: string } = {}) {
    const size = this.accounts.size
    const fromId = input.from || `acct-${(this.version % size) + 1}`
    const toId = input.to || `acct-${((this.version + 37) % size) + 1}`
    const from = this.accounts.get(fromId) || this.accounts.get('acct-1')!
    const to = this.accounts.get(toId) || this.accounts.get('acct-2')!
    const amount = Number(input.amount || ((this.version % 17) + 1) * 3.25)

    from.balance -= amount
    from.version++
    to.balance += amount
    to.version++
    this.version++

    this.totalsByRegion.set(from.region, (this.totalsByRegion.get(from.region) || 0) - amount)
    this.totalsByRegion.set(to.region, (this.totalsByRegion.get(to.region) || 0) + amount)

    const event: LedgerEvent = {
      id: this.version,
      from: from.id,
      to: to.id,
      amount,
      region: input.region || from.region,
      balanceFrom: Math.round(from.balance * 100) / 100,
      balanceTo: Math.round(to.balance * 100) / 100,
    }
    this.events.push(event)
    if (this.events.length > 200) this.events.shift()
    return { event, summary: this.summary(event.region) }
  }

  rebalance(region = 'EU') {
    let touched = 0
    for (const account of this.accounts.values()) {
      if (account.region !== region) continue
      const delta = ((account.version + this.version + touched) % 9) - 4
      account.balance += delta
      account.version++
      this.totalsByRegion.set(region, (this.totalsByRegion.get(region) || 0) + delta)
      touched++
      if (touched >= 24) break
    }
    this.version++
    return { touched, summary: this.summary(region) }
  }

  workflow(input: { action?: string; from?: string; to?: string; amount?: number; region?: string } = {}) {
    const action = String(input.action || (this.version % 2 === 0 ? 'transfer' : 'rebalance'))
    if (action === 'rebalance') {
      return {
        action,
        version: this.version + 1,
        result: this.rebalance(input.region || 'EU'),
      }
    }
    return {
      action: 'transfer',
      version: this.version + 1,
      result: this.transfer(input),
    }
  }
}

// Shared HTML template function — used by Koa and Fastify (string-based)
export function renderUserListHTML(users: User[]): string {
  const rows = users.map(u => 
    `    <tr>
      <td>${u.id}</td>
      <td>${u.name}</td>
      <td>${u.email}</td>
      <td>${u.role}</td>
      <td>${u.active ? 'Yes' : 'No'}</td>
    </tr>`
  ).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>User List</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
    th { background: #f5f5f5; font-weight: 600; }
    tr:nth-child(even) { background: #fafafa; }
  </style>
</head>
<body>
  <h1>User List</h1>
  <p>Total: ${users.length} users</p>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Name</th>
        <th>Email</th>
        <th>Role</th>
        <th>Active</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>
</body>
</html>`
}

// Shared HTML for a single user detail page
export function renderUserDetailHTML(user: User): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>User ${user.id}</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; }
    .field { margin: 0.5rem 0; }
    .label { font-weight: 600; display: inline-block; width: 80px; }
  </style>
</head>
<body>
  <h1>User Detail</h1>
  <div class="field"><span class="label">ID:</span> ${user.id}</div>
  <div class="field"><span class="label">Name:</span> ${user.name}</div>
  <div class="field"><span class="label">Email:</span> ${user.email}</div>
  <div class="field"><span class="label">Role:</span> ${user.role}</div>
  <div class="field"><span class="label">Active:</span> ${user.active ? 'Yes' : 'No'}</div>
  <a href="/html/users">Back to list</a>
</body>
</html>`
}

// Shared dashboard HTML — complex page with state, metrics, tables
// ── DataGrid data — complex HTML with mutations ──────────────────────────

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
export const GRID_ROW_COUNT = 500

export const GRID_COLUMN_LABELS: Record<string, string> = {
  id: 'ID', name: 'Name', email: 'Email', department: 'Department',
  role: 'Role', status: 'Status', score: 'Score', revenue: 'Revenue',
  lastActive: 'Last Active', region: 'Region',
}

export function createGridRow(id: number): GridRow {
  const index = id - 1
  const score = Math.round((50 + ((id * 37) % 500) / 10) * 10) / 10
  return {
    id,
    name: `Employee ${id}`,
    email: `emp${id}@corp.com`,
    department: ['Engineering', 'Sales', 'Marketing', 'HR', 'Finance', 'Legal', 'Support', 'Product'][index % 8],
    role: ['Manager', 'Senior', 'Junior', 'Intern', 'Lead', 'Director'][index % 6],
    status: score > 85 ? 'active' : score > 70 ? 'inactive' : 'suspended',
    score,
    revenue: Math.round((1000 + index * 47.3) * 100) / 100,
    lastActive: new Date(Date.UTC(2026, 0, 1) - index * 86400000).toISOString().split('T')[0],
    region: ['NA', 'EU', 'APAC', 'LATAM', 'MEA'][index % 5],
  }
}

/** Generate initial 500 rows */
export function createGridRows(count = GRID_ROW_COUNT): GridRow[] {
  return Array.from({ length: count }, (_, i) => createGridRow(i + 1))
}

/** Keep original rows for reference */
export const GRID_ROWS: GridRow[] = createGridRows()

/** Mutable grid state — shared across all non-Reactor servers */
export type SelectionMode = 'cell' | 'row' | 'column'

export interface CellSelection {
  rowIdx: number
  colIdx: number
}

export class GridState {
  rows: GridRow[]
  columns: (keyof GridRow)[]
  viewCount = 0
  nextId = GRID_ROW_COUNT + 1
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

  get lastUpdated() { return new Date(BENCHMARK_TIME_BASE + this.version * 1000).toISOString() }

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
    if (this.selectedCell.rowIdx < 0) return false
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
    const row = createGridRow(this.nextId++)
    this.rows.push(row)
    if (this.rows.length > GRID_ROW_COUNT) this.rows.shift()
    this.viewCount++
    this.version++
    return row
  }

  /** Remove the last row while keeping the benchmark grid at a stable size. */
  removeRow(): boolean {
    if (this.rows.length === 0) return false
    this.rows.pop()!
    this.rows.unshift(createGridRow(this.nextId++))
    this.viewCount++
    this.version++
    return true
  }

  /** Change a cell value (score) on a random row */
  changeCell(rowIdx: number): GridRow | null {
    const row = this.rows[rowIdx % this.rows.length]
    if (!row) return null
    row.score = Math.round((50 + ((row.id * 17 + this.version * 13) % 500) / 10) * 10) / 10
    row.status = row.score > 85 ? 'active' : row.score > 70 ? 'inactive' : 'suspended'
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

/** Render a single cell value */
function renderCell(row: GridRow, col: keyof GridRow): string {
  if (col === 'status') {
    const cls = row.status === 'active' ? 'badge-active' : row.status === 'inactive' ? 'badge-inactive' : 'badge-suspended'
    return `<span class="badge ${cls}">${row.status}</span>`
  }
  if (col === 'revenue') return `$${row.revenue.toFixed(2)}`
  return `${row[col]}`
}

/** Render datagrid HTML with dynamic rows and column order */
export function renderDataGridHTML(state: GridState, highlightRow: number = 0): string {
  const cols = state.columns
  const headerCells = cols.map(c => `<th>${GRID_COLUMN_LABELS[c]}</th>`).join('')
  const rows = state.rows.map(r => {
    const highlight = r.id === highlightRow ? ' style="background:#fff9c4"' : ''
    const cells = cols.map(c => `<td>${renderCell(r, c)}</td>`).join('')
    return `    <tr${highlight}>${cells}</tr>`
  }).join('\n')

  const summary = state.getSummary()

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>DataGrid — Employee Dashboard</title>
  <style>
    body{font-family:sans-serif;margin:0;background:#f8f9fa}
    .header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}
    .header h1{margin:0;font-size:1.3rem}
    .toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}
    .toolbar .info{color:#666;font-size:.85rem}
    .toolbar .info strong{color:#1a1a2e}
    .container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}
    table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}
    th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0}
    td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap}
    tr:hover{background:#f0f4ff}
    .badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}
    .badge-active{background:#e8f5e9;color:#2e7d32}
    .badge-inactive{background:#f5f5f5;color:#999}
    .badge-suspended{background:#ffebee;color:#c62828}
    .summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}
    .summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}
    .summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}
    .summary .card .lbl{color:#888;font-size:.75rem}
    .table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}
  </style>
</head>
<body>
  <div class="header"><h1>Employee DataGrid</h1><div>HR Dashboard</div></div>
  <div class="toolbar">
    <div class="info">Showing <strong>${state.rows.length}</strong> employees · Views: <strong>${state.viewCount}</strong> · Last updated: <strong>${state.lastUpdated}</strong></div>
  </div>
  <div class="container">
    <div class="summary">
      <div class="card"><div class="val">${summary.activeCount}</div><div class="lbl">Active</div></div>
      <div class="card"><div class="val">${summary.inactiveCount}</div><div class="lbl">Inactive</div></div>
      <div class="card"><div class="val">${summary.suspendedCount}</div><div class="lbl">Suspended</div></div>
      <div class="card"><div class="val">${summary.avgScore}</div><div class="lbl">Avg Score</div></div>
      <div class="card"><div class="val">${summary.totalRevenue}</div><div class="lbl">Total Revenue</div></div>
    </div>
    <div class="table-wrap">
    <table>
      <thead><tr>${headerCells}</tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    </div>
  </div>
</body>
</html>`
}

// ── WebForm data — one endpoint, repeated form mutations ───────────────

export type WebFormFieldType = 'text' | 'email' | 'number' | 'select' | 'textarea'

export interface WebFormField {
  name: string
  label: string
  section: string
  type: WebFormFieldType
  value: string
  required: boolean
  options?: string[]
  touched: boolean
  error: string
}

export interface WebFormHistoryEntry {
  version: number
  field: string
  value: string
  at: string
}

export interface WebFormSectionSummary {
  name: string
  total: number
  complete: number
  errors: number
}

const WEBFORM_DEFS: Array<Omit<WebFormField, 'value' | 'touched' | 'error'>> = [
  { name: 'companyName', label: 'Company name', section: 'Account', type: 'text', required: true },
  { name: 'accountType', label: 'Account type', section: 'Account', type: 'select', required: true, options: ['startup', 'growth', 'enterprise'] },
  { name: 'ownerName', label: 'Owner name', section: 'Account', type: 'text', required: true },
  { name: 'ownerEmail', label: 'Owner email', section: 'Account', type: 'email', required: true },
  { name: 'region', label: 'Region', section: 'Account', type: 'select', required: true, options: ['NA', 'EU', 'APAC', 'LATAM', 'MEA'] },
  { name: 'contactName', label: 'Contact name', section: 'Contact', type: 'text', required: true },
  { name: 'contactEmail', label: 'Contact email', section: 'Contact', type: 'email', required: true },
  { name: 'phone', label: 'Phone', section: 'Contact', type: 'text', required: false },
  { name: 'timezone', label: 'Timezone', section: 'Contact', type: 'select', required: true, options: ['UTC', 'America/New_York', 'Europe/Berlin', 'Asia/Shanghai'] },
  { name: 'billingPlan', label: 'Billing plan', section: 'Billing', type: 'select', required: true, options: ['monthly', 'annual', 'enterprise'] },
  { name: 'seatCount', label: 'Seat count', section: 'Billing', type: 'number', required: true },
  { name: 'budget', label: 'Budget', section: 'Billing', type: 'number', required: false },
  { name: 'invoiceEmail', label: 'Invoice email', section: 'Billing', type: 'email', required: true },
  { name: 'featureSet', label: 'Feature set', section: 'Preferences', type: 'select', required: true, options: ['core', 'analytics', 'automation', 'all'] },
  { name: 'sla', label: 'SLA', section: 'Preferences', type: 'select', required: true, options: ['standard', 'priority', 'dedicated'] },
  { name: 'dataRetention', label: 'Data retention', section: 'Preferences', type: 'select', required: true, options: ['30d', '90d', '1y', '7y'] },
  { name: 'compliance', label: 'Compliance', section: 'Compliance', type: 'select', required: true, options: ['none', 'soc2', 'hipaa', 'gdpr'] },
  { name: 'riskScore', label: 'Risk score', section: 'Compliance', type: 'number', required: true },
  { name: 'approvalOwner', label: 'Approval owner', section: 'Compliance', type: 'text', required: true },
  { name: 'notes', label: 'Notes', section: 'Notes', type: 'textarea', required: false },
]

export function normalizeFormInput(input: any): Record<string, string> {
  if (!input) return {}
  if (typeof input === 'string') {
    let raw: any = input
    if (input.startsWith('"')) {
      try { raw = JSON.parse(input) } catch { raw = input }
    }
    if (typeof raw === 'string') return Object.fromEntries(new URLSearchParams(raw))
    if (raw && typeof raw === 'object') return normalizeFormInput(raw)
    return {}
  }
  if (typeof input === 'object') {
    const source = input.fields && typeof input.fields === 'object' ? input.fields : input
    return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, String(value ?? '')]))
  }
  return {}
}

export class WebFormState {
  fields: WebFormField[]
  version = 0
  submissions = 0
  history: WebFormHistoryEntry[] = []

  constructor(readonly label: string) {
    this.fields = WEBFORM_DEFS.map((field, index) => ({
      ...field,
      value: field.type === 'number'
        ? String(10 + index)
        : field.options?.[index % field.options.length] ?? `${field.label} ${index + 1}`,
      touched: false,
      error: '',
    }))
  }

  submit(input: any = {}) {
    const form = normalizeFormInput(input)
    const fieldIndex = Number(form.fieldIndex || this.version) % this.fields.length
    const field = this.fields[fieldIndex]
    const nextValue = form.value !== undefined && form.value !== ''
      ? form.value
      : this.nextValueFor(field, fieldIndex)

    field.value = nextValue
    field.touched = true
    field.error = this.validate(field)
    this.version++
    this.submissions++
    this.history.push({
      version: this.version,
      field: field.name,
      value: nextValue,
      at: new Date(BENCHMARK_TIME_BASE + this.version * 1000).toISOString(),
    })
    if (this.history.length > 12) this.history.shift()

    return this.view()
  }

  view() {
    const sections = this.sectionSummary()
    const complete = sections.reduce((sum, section) => sum + section.complete, 0)
    const total = sections.reduce((sum, section) => sum + section.total, 0)
    const errors = sections.reduce((sum, section) => sum + section.errors, 0)
    return {
      label: this.label,
      version: this.version,
      submissions: this.submissions,
      nextFieldIndex: this.version % this.fields.length,
      fields: this.fields,
      fieldGroups: sections.map(section => ({
        name: section.name,
        fields: this.fields.filter(field => field.section === section.name),
      })),
      sections,
      history: [...this.history].reverse(),
      complete,
      total,
      errors,
      completionPercent: total === 0 ? 0 : Math.round((complete / total) * 100),
      status: errors === 0 ? 'ready' : 'needs review',
    }
  }

  private nextValueFor(field: WebFormField, fieldIndex: number) {
    if (field.options?.length) return field.options[(this.version + fieldIndex + 1) % field.options.length]
    if (field.type === 'number') return String((this.version + 1) * 3 + fieldIndex)
    if (field.type === 'email') return `${field.name}.${this.version + 1}@example.com`
    return `${field.label} update ${this.version + 1}`
  }

  private validate(field: WebFormField) {
    if (field.required && field.value.trim() === '') return 'Required'
    if (field.type === 'email' && !field.value.includes('@')) return 'Invalid email'
    if (field.type === 'number' && Number.isNaN(Number(field.value))) return 'Must be a number'
    return ''
  }

  private sectionSummary(): WebFormSectionSummary[] {
    const sections = [...new Set(this.fields.map(field => field.section))]
    return sections.map(name => {
      const fields = this.fields.filter(field => field.section === name)
      return {
        name,
        total: fields.length,
        complete: fields.filter(field => field.value.trim() !== '').length,
        errors: fields.filter(field => field.error).length,
      }
    })
  }
}

// Shared dashboard HTML — complex page with state, metrics, tables
export function renderDashboardHTML(metrics: typeof METRICS, orders: Order[], products: Product[]): string {
  const orderRows = orders.slice(0, 50).map(o =>
    `    <tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td><td>${o.date}</td></tr>`
  ).join('\n')

  const productRows = products.slice(0, 20).map(p =>
    `    <tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
  ).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Dashboard</title>
  <style>
    body{font-family:sans-serif;margin:0;background:#f8f9fa}
    .header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}
    .header h1{margin:0;font-size:1.3rem}
    .header .user{color:#7c83ff}
    .container{max-width:1200px;margin:1rem auto;padding:0 1rem}
    .metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem}
    .metric{background:#fff;border-radius:8px;padding:1rem;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.06)}
    .metric .value{font-size:1.6rem;font-weight:700;color:#1a1a2e}
    .metric .label{color:#888;font-size:.8rem;margin-top:.25rem}
    table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);margin-bottom:1.5rem}
    th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600;font-size:.85rem;color:#555}
    td{padding:8px 12px;border-top:1px solid #eee;font-size:.9rem}
    .badge{display:inline-block;padding:2px 8px;border-radius:12px;font-size:.75rem;font-weight:600}
    .badge.pending{background:#fff3e0;color:#e65100}
    .badge.processing{background:#e3f2fd;color:#1565c0}
    .badge.shipped{background:#e8f5e9;color:#2e7d32}
    .badge.delivered{background:#f3e5f5;color:#7b1fa2}
    .badge.cancelled{background:#ffebee;color:#c62828}
  </style>
</head>
<body>
  <div class="header"><h1>Dashboard</h1><div class="user">Admin</div></div>
  <div class="container">
    <div class="metrics">
      <div class="metric"><div class="value">$${(metrics.revenue / 1000).toFixed(1)}K</div><div class="label">Revenue</div></div>
      <div class="metric"><div class="value">${metrics.orders.toLocaleString()}</div><div class="label">Orders</div></div>
      <div class="metric"><div class="value">${metrics.customers.toLocaleString()}</div><div class="label">Customers</div></div>
      <div class="metric"><div class="value">${(metrics.conversionRate * 100).toFixed(1)}%</div><div class="label">Conversion</div></div>
    </div>
    <h2>Recent Orders</h2>
    <table>
      <thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>
${orderRows}
      </tbody>
    </table>
    <h2>Top Products</h2>
    <table>
      <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
      <tbody>
${productRows}
      </tbody>
    </table>
  </div>
</body>
</html>`
}
