/**
 * Tests for the core-ui DataGrid — pure HTML template component.
 *
 * The DataGrid only reads query params via `useRequest` and memoizes the sorted
 * view via `useMemo`. We mock those two hooks so the component can run in
 * isolation (no ReactorCenter needed) and assert on the rendered HTML string.
 *
 * Verifies:
 *   - Table renders with correct headers
 *   - Data rows render
 *   - Empty message shows when there is no data
 *   - Sorting links point at the right query params
 *   - Pagination links point at the right query params
 *   - No client-side JavaScript is emitted (pure HTML/MVC style)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Hoisted holder so the mock factory (which is hoisted above all imports) can
// close over a stable reference. Tests mutate `requestState.query` per case.
const { requestState } = vi.hoisted(() => ({
  requestState: { query: {} as Record<string, string> },
}))

vi.mock('server-reactor', async (importOriginal) => {
  const actual = await importOriginal() as typeof import('server-reactor')
  return {
    ...actual,
    // Pure HTML template components only consume the request query.
    useRequest: () => ({
      method: 'GET',
      url: '/',
      path: '/',
      query: requestState.query,
      headers: {},
      params: {},
    }),
    // No hook context in unit tests — just compute the value eagerly.
    useMemo: <T,>(factory: () => T, _deps: any[]): T => factory(),
  }
})

import { executeToString, type WriterNode } from 'server-reactor'
import { DataGrid, type ColumnDef, type DataGridProps } from './index.js'

function render(props: DataGridProps): string {
  const writer = DataGrid(props) as WriterNode
  return executeToString(writer)
}

interface User {
  id: number
  name: string
  age: number
  role: string
}

const USERS: User[] = [
  { id: 1, name: 'Alice', age: 30, role: 'admin' },
  { id: 2, name: 'Bob', age: 25, role: 'user' },
  { id: 3, name: 'Charlie', age: 35, role: 'user' },
  { id: 4, name: 'Diana', age: 28, role: 'editor' },
  { id: 5, name: 'Eve', age: 40, role: 'admin' },
]

const COLUMNS: ColumnDef<User>[] = [
  { key: 'id', label: 'ID', sortable: true, width: '60px' },
  { key: 'name', label: 'Name', sortable: true },
  { key: 'age', label: 'Age', sortable: true, align: 'right' },
  { key: 'role', label: 'Role' },
]

beforeEach(() => {
  requestState.query = {}
})

describe('DataGrid — basic rendering', () => {
  it('renders table with correct headers', () => {
    const html = render({ columns: COLUMNS, data: USERS })

    expect(html).toContain('<table')
    expect(html).toContain('<thead')
    expect(html).toContain('<th')
    expect(html).toContain('ID')
    expect(html).toContain('Name')
    expect(html).toContain('Age')
    expect(html).toContain('Role')
  })

  it('renders data rows', () => {
    const html = render({ columns: COLUMNS, data: USERS })

    expect(html).toContain('Alice')
    expect(html).toContain('Bob')
    expect(html).toContain('Charlie')
    expect(html).toContain('30')
    expect(html).toContain('admin')
    // Single page (default pageSize 10) → all rows visible
    expect(html).toContain('5 rows')
  })

  it('shows empty message when no data', () => {
    const html = render({ columns: COLUMNS, data: [], emptyMessage: 'No users found' })

    expect(html).toContain('No users found')
  })

  it('shows default empty message when data is empty and no message provided', () => {
    const html = render({ columns: COLUMNS, data: [] })

    expect(html).toContain('No data')
  })
})

describe('DataGrid — sorting links', () => {
  it('renders sortable column headers as <a> links with query params', () => {
    const html = render({ columns: COLUMNS, data: USERS, queryKey: 'users' })

    // Sortable columns (id, name, age) get links
    expect(html).toContain('users_sort=id')
    expect(html).toContain('users_sort=name')
    expect(html).toContain('users_sort=age')
    // Non-sortable column (role) must NOT produce a sort link
    expect(html).not.toContain('users_sort=role')
    // First click defaults to ascending
    expect(html).toContain('users_dir=asc')
  })

  it('toggles direction and shows indicator when a column is already sorted', () => {
    requestState.query = { grid_sort: 'name', grid_dir: 'asc' }
    const html = render({ columns: COLUMNS, data: USERS, title: 'grid' })

    // Already asc → next click should switch to desc
    expect(html).toContain('grid_sort=name')
    expect(html).toContain('grid_dir=desc')
    // Ascending indicator present on the sorted column
    expect(html).toContain('↑')
  })

  it('sorts rows by a string column ascending', () => {
    requestState.query = { grid_sort: 'name', grid_dir: 'asc' }
    const html = render({ columns: COLUMNS, data: USERS, title: 'grid' })

    const alicePos = html.indexOf('Alice')
    const bobPos = html.indexOf('Bob')
    expect(alicePos).toBeGreaterThan(-1)
    expect(bobPos).toBeGreaterThan(-1)
    expect(alicePos).toBeLessThan(bobPos)
  })

  it('sorts rows by a numeric column ascending', () => {
    requestState.query = { grid_sort: 'age', grid_dir: 'asc' }
    const html = render({ columns: COLUMNS, data: USERS, title: 'grid' })

    // Bob (25) should come before Alice (30)
    const bobPos = html.indexOf('Bob')
    const alicePos = html.indexOf('Alice')
    expect(bobPos).toBeGreaterThan(-1)
    expect(alicePos).toBeGreaterThan(-1)
    expect(bobPos).toBeLessThan(alicePos)
  })
})

describe('DataGrid — pagination links', () => {
  it('renders pagination links when data exceeds page size', () => {
    const html = render({ columns: COLUMNS, data: USERS, pageSize: 2, title: 'grid' })

    expect(html).toContain('coreui-pagination')
    // On page 1 the Next link is present, the Prev link is not
    expect(html).toContain('Next')
    expect(html).not.toContain('Prev')
    // Page 1 is current (a <span>), pages 2 and 3 are <a> links
    expect(html).toContain('grid_page=2')
    expect(html).toContain('grid_page=3')
  })

  it('hides pagination when all data fits on one page', () => {
    const html = render({ columns: COLUMNS, data: USERS, pageSize: 10 })

    expect(html).not.toContain('coreui-pagination')
  })

  it('emits prev/next links pointing at the adjacent pages', () => {
    requestState.query = { grid_page: '2' }
    const html = render({ columns: COLUMNS, data: USERS, pageSize: 2, title: 'grid' })

    // On page 2 of 3 → Prev → page 1, Next → page 3
    expect(html).toContain('grid_page=1')
    expect(html).toContain('grid_page=3')
  })

  it('omits Prev link on the first page and Next link on the last page', () => {
    requestState.query = { grid_page: '3' }
    const html = render({ columns: COLUMNS, data: USERS, pageSize: 2, title: 'grid' })

    // On the last page (3 of 3) the Next link should be absent
    expect(html).toContain('grid_page=2') // Prev target still present
    expect(html).not.toContain('grid_page=4')
  })
})

describe('DataGrid — pure HTML (no client JavaScript)', () => {
  it('does not emit __rc, onclick, or <script> for grid interactions', () => {
    const html = render({ columns: COLUMNS, data: USERS, pageSize: 2, title: 'grid' })

    expect(html).not.toContain('__rc')
    expect(html).not.toContain('onclick')
    expect(html).not.toContain('onchange')
    expect(html).not.toMatch(/<script[\s>]/i)
    // Navigation is plain <a href="?..."> links
    expect(html).toContain('href="?')
  })
})
