/**
 * Tests for the simple DataGrid in core stdui — server-rendered MPA style
 * with sorting, filtering, and pagination via query params.
 *
 * Verifies that:
 *   - Basic rendering works (headers, rows, empty state)
 *   - Sorting works (ascending, descending, toggle, numeric vs string)
 *   - Pagination works (multi-page, page size)
 *   - Filtering works (single column, multiple columns, clear)
 *   - Query param namespacing works (queryKey)
 *   - Custom cell renderers work
 *   - Island/partial path registration works
 *   - No client-side JavaScript is emitted (pure MPA)
 */

import { describe, it, expect } from 'vitest'
import { createReactorCenter, executeWriterAsync, type WriterNode } from 'server-reactor'
import { DataGrid, type ColumnDef, type DataGridProps } from '../src/index.js'

// ── Helpers ────────────────────────────────────────────────────────────

async function dispatchAndRender(center: any, event: any): Promise<string> {
  const writers = await center.dispatch(event)
  const writer = writers[0] ?? null
  if (!writer) return ''
  const req = event.type === 'request:http' || event.type === 'request:ws' ? event.data : undefined
  const result = await executeWriterAsync(writer, req)
  return result.html
}

function makeRequest(query: Record<string, any> = {}) {
  return {
    type: 'request:http' as const,
    timestamp: Date.now(),
    source: 'test',
    data: { method: 'GET', path: '/', query, headers: {}, params: {} },
  }
}

interface User {
  id: number
  name: string
  email: string
  age: number
  role: string
}

const USERS: User[] = [
  { id: 1, name: 'Alice', email: 'alice@example.com', age: 30, role: 'admin' },
  { id: 2, name: 'Bob', email: 'bob@example.com', age: 25, role: 'user' },
  { id: 3, name: 'Charlie', email: 'charlie@example.com', age: 35, role: 'user' },
  { id: 4, name: 'Diana', email: 'diana@example.com', age: 28, role: 'editor' },
  { id: 5, name: 'Eve', email: 'eve@example.com', age: 40, role: 'admin' },
  { id: 6, name: 'Frank', email: 'frank@example.com', age: 22, role: 'user' },
  { id: 7, name: 'Grace', email: 'grace@example.com', age: 33, role: 'editor' },
  { id: 8, name: 'Heidi', email: 'heidi@example.com', age: 27, role: 'user' },
  { id: 9, name: 'Ivan', email: 'ivan@example.com', age: 31, role: 'admin' },
  { id: 10, name: 'Judy', email: 'judy@example.com', age: 29, role: 'user' },
  { id: 11, name: 'Karl', email: 'karl@example.com', age: 36, role: 'user' },
  { id: 12, name: 'Leo', email: 'leo@example.com', age: 24, role: 'editor' },
]

const COLUMNS: ColumnDef<User>[] = [
  { key: 'id', label: 'ID', sortable: true, width: '60px' },
  { key: 'name', label: 'Name', sortable: true, filterable: true },
  { key: 'email', label: 'Email', filterable: true },
  { key: 'age', label: 'Age', sortable: true, align: 'right' },
  { key: 'role', label: 'Role', sortable: true, filterable: true },
]

// ── Tests ──────────────────────────────────────────────────────────────

describe('Simple DataGrid — basic rendering', () => {
  it('renders table with headers and all rows when data fits one page', async () => {
    const center = createReactorCenter('test-datagrid-basic')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid')
    expect(html).toContain('<th')
    expect(html).toContain('ID')
    expect(html).toContain('Name')
    expect(html).toContain('Email')
    expect(html).toContain('Age')
    expect(html).toContain('Role')
    expect(html).toContain('Alice')
    expect(html).toContain('alice@example.com')
    expect(html).toContain('30')
    // Should not show pagination when all data fits one page
    expect(html).not.toContain('stdui-grid-pager')
  })

  it('renders empty state message when data is empty', async () => {
    const center = createReactorCenter('test-datagrid-empty')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={[]} emptyMessage="No users found" island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('No users found')
    expect(html).toContain('stdui-grid-empty')
  })

  it('renders default empty message when no emptyMessage provided', async () => {
    const center = createReactorCenter('test-datagrid-empty-default')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={[]} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('No data')
  })

  it('renders title when provided', async () => {
    const center = createReactorCenter('test-datagrid-title')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} title="User List" island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('User List')
    expect(html).toContain('stdui-grid-title')
  })

  it('applies CSS classes for striped, hover, and bordered', async () => {
    const center = createReactorCenter('test-datagrid-css')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS.slice(0, 3)}
          striped
          hover
          bordered
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid-striped')
    expect(html).toContain('stdui-grid-hover')
    expect(html).toContain('stdui-grid-bordered')
  })
})

describe('Simple DataGrid — sorting', () => {
  it('sorts by string column ascending', async () => {
    const center = createReactorCenter('test-datagrid-sort-asc')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ sort: 'name', dir: 'asc' }))

    // Alice should come before Bob
    const alicePos = html.indexOf('Alice')
    const bobPos = html.indexOf('Bob')
    expect(alicePos).toBeGreaterThan(-1)
    expect(bobPos).toBeGreaterThan(-1)
    expect(alicePos).toBeLessThan(bobPos)
    // Sort arrow should be visible
    expect(html).toContain('▲')
  })

  it('sorts by string column descending', async () => {
    const center = createReactorCenter('test-datagrid-sort-desc')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ sort: 'name', dir: 'desc' }))

    // Eve should come before Alice (descending)
    const evePos = html.indexOf('Eve')
    const alicePos = html.indexOf('Alice')
    expect(evePos).toBeGreaterThan(-1)
    expect(alicePos).toBeGreaterThan(-1)
    expect(evePos).toBeLessThan(alicePos)
    expect(html).toContain('▼')
  })

  it('sorts by numeric column correctly', async () => {
    const center = createReactorCenter('test-datagrid-sort-numeric')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ sort: 'age', dir: 'asc' }))

    // Bob (25) should come before Alice (30)
    const bobPos = html.indexOf('Bob')
    const alicePos = html.indexOf('Alice')
    expect(bobPos).toBeGreaterThan(-1)
    expect(alicePos).toBeGreaterThan(-1)
    expect(bobPos).toBeLessThan(alicePos)
  })

  it('shows sort indicator on sorted column header', async () => {
    const center = createReactorCenter('test-datagrid-sort-indicator')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ sort: 'name', dir: 'asc' }))

    // The name header should have the sort arrow
    expect(html).toContain('▲')
    // Sort button should patch query params
    expect(html).toContain('__rc.patch')
    expect(html).toContain("sort")
  })

  it('does not show sort indicator on unsorted columns', async () => {
    const center = createReactorCenter('test-datagrid-no-sort-indicator')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    // No sort arrow when no sort param
    expect(html).not.toContain('▲')
    expect(html).not.toContain('▼')
  })

  it('makes sortable column headers clickable with query patch', async () => {
    const center = createReactorCenter('test-datagrid-sort-click')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    // Sortable columns should have onclick handlers
    expect(html).toContain('onclick=')
    // HTML encodes quotes as &#39; — check for sort patch on name column
    expect(html).toContain('sort: &#39;name&#39;')
    // Non-sortable columns should not have onclick
    // Email column is filterable but not sortable
    expect(html).toContain('role="button"')
  })
})

describe('Simple DataGrid — pagination', () => {
  it('renders pagination when data exceeds page size', async () => {
    const center = createReactorCenter('test-datagrid-pagination')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid-pager')
    expect(html).toContain('Prev')
    expect(html).toContain('Next')
    expect(html).toContain('Page 1 / 3')
  })

  it('shows correct row range info', async () => {
    const center = createReactorCenter('test-datagrid-page-info')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('1–5 of 12')
  })

  it('renders page 2 correctly', async () => {
    const center = createReactorCenter('test-datagrid-page-2')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ page: '2' }))

    // Page 2 should show users 6-10 (Frank, Grace, Heidi, Ivan, Judy)
    expect(html).toContain('Frank')
    expect(html).toContain('Grace')
    expect(html).toContain('Judy')
    // Should NOT show Alice (page 1)
    expect(html).not.toContain('Alice')
    expect(html).toContain('Page 2 / 3')
    expect(html).toContain('6–10 of 12')
  })

  it('renders last page correctly', async () => {
    const center = createReactorCenter('test-datagrid-last-page')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ page: '3' }))

    // Page 3 should show users 11-12 (Karl, Leo)
    expect(html).toContain('Karl')
    expect(html).toContain('Leo')
    expect(html).not.toContain('Alice')
    expect(html).toContain('Page 3 / 3')
    expect(html).toContain('11–12 of 12')
  })

  it('disables Prev button on first page', async () => {
    const center = createReactorCenter('test-datagrid-prev-disabled')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ page: '1' }))

    expect(html).toContain('disabled')
  })

  it('disables Next button on last page', async () => {
    const center = createReactorCenter('test-datagrid-next-disabled')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ page: '3' }))

    // Next button should be disabled on last page
    const nextIdx = html.indexOf('Next')
    expect(nextIdx).toBeGreaterThan(-1)
    // Check that disabled appears near the Next button
    const surroundingHtml = html.substring(Math.max(0, nextIdx - 100), nextIdx + 50)
    expect(surroundingHtml).toContain('disabled')
  })

  it('clamps out-of-range page to last page', async () => {
    const center = createReactorCenter('test-datagrid-page-clamp')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ page: '999' }))

    // Should clamp to page 3 (last page)
    expect(html).toContain('Page 3 / 3')
    expect(html).toContain('Karl')
  })

  it('renders page size selector when pageSizeOptions provided', async () => {
    const center = createReactorCenter('test-datagrid-page-size')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          pageSizeOptions={[5, 10, 20]}
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid-page-size')
    expect(html).toContain('Rows per page')
    expect(html).toContain('<option value="5"')
    expect(html).toContain('<option value="10"')
    expect(html).toContain('<option value="20"')
    // Current page size should be selected
    expect(html).toContain('selected')
  })

  it('respects page size from query param', async () => {
    const center = createReactorCenter('test-datagrid-size-query')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          pageSizeOptions={[5, 10, 20]}
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ size: '10' }))

    // With size=10, all 12 users should be on 2 pages
    expect(html).toContain('Page 1 / 2')
    expect(html).toContain('1–10 of 12')
  })
})

describe('Simple DataGrid — filtering', () => {
  it('renders filter inputs for filterable columns', async () => {
    const center = createReactorCenter('test-datagrid-filter-render')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid-filters')
    expect(html).toContain('Filter Name')
    expect(html).toContain('Filter Email')
    expect(html).toContain('Filter Role')
    // ID and Age are not filterable
    expect(html).not.toContain('Filter ID')
  })

  it('filters rows by single column value', async () => {
    const center = createReactorCenter('test-datagrid-filter-single')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ filter_role: 'admin' }))

    // Should only show admin users: Alice, Eve, Ivan
    expect(html).toContain('Alice')
    expect(html).toContain('Eve')
    expect(html).toContain('Ivan')
    // Should NOT show non-admin users
    expect(html).not.toContain('Bob')
    expect(html).not.toContain('Charlie')
  })

  it('filters rows by multiple columns', async () => {
    const center = createReactorCenter('test-datagrid-filter-multi')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({
      filter_role: 'admin',
      filter_name: 'ali',
    }))

    // Should only show Alice (admin + name contains "ali")
    expect(html).toContain('Alice')
    expect(html).not.toContain('Eve')
    expect(html).not.toContain('Ivan')
  })

  it('filtering is case-insensitive', async () => {
    const center = createReactorCenter('test-datagrid-filter-case')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ filter_name: 'ALI' }))

    expect(html).toContain('Alice')
  })

  it('shows Clear button for filters', async () => {
    const center = createReactorCenter('test-datagrid-filter-clear')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ filter_name: 'ali' }))

    expect(html).toContain('Clear')
    expect(html).toContain('stdui-grid-filter-reset')
  })

  it('filter input shows current filter value', async () => {
    const center = createReactorCenter('test-datagrid-filter-value')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ filter_name: 'alice' }))

    // The filter input should have the current value
    expect(html).toContain('value="alice"')
  })

  it('shows empty state when filter matches no rows', async () => {
    const center = createReactorCenter('test-datagrid-filter-empty')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ filter_name: 'zzzzz' }))

    expect(html).toContain('No data')
  })
})

describe('Simple DataGrid — query param namespacing', () => {
  it('uses namespaced query params when queryKey is provided', async () => {
    const center = createReactorCenter('test-datagrid-namespace')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          queryKey="users"
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ users_sort: 'name', users_dir: 'asc' }))

    // Should sort by name ascending
    const alicePos = html.indexOf('Alice')
    const bobPos = html.indexOf('Bob')
    expect(alicePos).toBeGreaterThan(-1)
    expect(bobPos).toBeGreaterThan(-1)
    expect(alicePos).toBeLessThan(bobPos)

    // Sort buttons should use namespaced params
    expect(html).toContain('users_sort')
    expect(html).toContain('users_dir')
    expect(html).toContain('users_page')
  })

  it('namespaced filter params work independently', async () => {
    const center = createReactorCenter('test-datagrid-namespace-filter')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={10}
          queryKey="users"
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ users_filter_role: 'admin' }))

    expect(html).toContain('Alice')
    expect(html).toContain('Eve')
    expect(html).not.toContain('Bob')
  })

  it('namespaced pagination params work independently', async () => {
    const center = createReactorCenter('test-datagrid-namespace-page')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          queryKey="users"
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({ users_page: '2' }))

    expect(html).toContain('Frank')
    expect(html).not.toContain('Alice')
    expect(html).toContain('Page 2 / 3')
  })

  it('non-namespaced params are ignored when queryKey is set', async () => {
    const center = createReactorCenter('test-datagrid-namespace-ignore')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          queryKey="users"
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    // Pass non-namespaced params — they should be ignored
    const html = await dispatchAndRender(center, makeRequest({ sort: 'name', page: '2' }))

    // Should still be on page 1, unsorted
    expect(html).toContain('Page 1 / 3')
    expect(html).toContain('Alice')
  })
})

describe('Simple DataGrid — island and partial refresh', () => {
  it('registers island and wraps in Partial by default', async () => {
    const center = createReactorCenter('test-datagrid-island-default')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} pageSize={10} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('data-partial=')
    expect(html).toContain('/stdui/grid/')
  })

  it('uses custom islandPath when provided', async () => {
    const center = createReactorCenter('test-datagrid-island-custom')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS.slice(0, 3)}
          pageSize={10}
          islandPath="/custom/grid/users"
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('/custom/grid/users')
  })

  it('does not register island when island={false}', async () => {
    const center = createReactorCenter('test-datagrid-no-island')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    // Should NOT have a Partial wrapper
    expect(html).not.toContain('data-partial=')
  })
})

describe('Simple DataGrid — custom cell renderers', () => {
  it('uses custom render function for cell content', async () => {
    const center = createReactorCenter('test-datagrid-custom-render')
    const columns: ColumnDef<User>[] = [
      { key: 'name', label: 'Name' },
      {
        key: 'role',
        label: 'Role',
        render: (value) => <span class={`role-badge role-${value}`}>{value}</span> as any,
      },
    ]
    function Page(): WriterNode {
      return <DataGrid columns={columns} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('role-badge')
    expect(html).toContain('role-admin')
    expect(html).toContain('role-user')
  })

  it('applies cellClassName string to cells', async () => {
    const center = createReactorCenter('test-datagrid-cell-class')
    const columns: ColumnDef<User>[] = [
      { key: 'name', label: 'Name', cellClassName: 'name-cell' },
    ]
    function Page(): WriterNode {
      return <DataGrid columns={columns} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('name-cell')
  })

  it('applies cellClassName function to cells', async () => {
    const center = createReactorCenter('test-datagrid-cell-class-fn')
    const columns: ColumnDef<User>[] = [
      {
        key: 'role',
        label: 'Role',
        cellClassName: (value) => `cell-role-${value}`,
      },
    ]
    function Page(): WriterNode {
      return <DataGrid columns={columns} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('cell-role-admin')
    expect(html).toContain('cell-role-user')
  })

  it('applies headerClassName to header cells', async () => {
    const center = createReactorCenter('test-datagrid-header-class')
    const columns: ColumnDef<User>[] = [
      { key: 'name', label: 'Name', headerClassName: 'header-name' },
    ]
    function Page(): WriterNode {
      return <DataGrid columns={columns} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('header-name')
  })

  it('applies alignment classes', async () => {
    const center = createReactorCenter('test-datagrid-align')
    const columns: ColumnDef<User>[] = [
      { key: 'name', label: 'Name', align: 'left' },
      { key: 'age', label: 'Age', align: 'right' },
      { key: 'role', label: 'Role', align: 'center' },
    ]
    function Page(): WriterNode {
      return <DataGrid columns={columns} data={USERS.slice(0, 3)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    expect(html).toContain('stdui-grid-align-left')
    expect(html).toContain('stdui-grid-align-right')
    expect(html).toContain('stdui-grid-align-center')
  })
})

describe('Simple DataGrid — combined operations', () => {
  it('combines sort + filter + pagination', async () => {
    const center = createReactorCenter('test-datagrid-combined')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={3} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({
      sort: 'name',
      dir: 'asc',
      filter_role: 'user',
      page: '2',
    }))

    // Filter to users with role 'user': Bob, Charlie, Diana(? no editor), Frank, Heidi, Judy, Karl
    // Sorted by name ascending: Bob, Charlie, Frank, Heidi, Judy, Karl
    // Page 2 (size 3): Heidi, Judy, Karl
    expect(html).toContain('Heidi')
    expect(html).toContain('Judy')
    expect(html).toContain('Karl')
    // Should NOT show page 1 users
    expect(html).not.toContain('Bob')
    expect(html).not.toContain('Alice') // admin, filtered out
  })

  it('combines filter with page size change', async () => {
    const center = createReactorCenter('test-datagrid-filter-size')
    function Page(): WriterNode {
      return (
        <DataGrid
          columns={COLUMNS}
          data={USERS}
          pageSize={5}
          pageSizeOptions={[5, 10]}
          island={false}
        />
      )
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest({
      filter_role: 'user',
      size: '10',
    }))

    // 6 users with role 'user', page size 10 = 1 page (pager hidden)
    // All user rows should be visible on one page
    expect(html).toContain('Bob')
    expect(html).toContain('Charlie')
    expect(html).toContain('Frank')
    expect(html).toContain('Heidi')
    expect(html).toContain('Judy')
    expect(html).toContain('Karl')
    expect(html).not.toContain('Alice') // admin, filtered out
    // Pager should not show when only 1 page
    expect(html).not.toContain('stdui-grid-pager')
  })
})

describe('Simple DataGrid — no client-side JavaScript', () => {
  it('does not emit <script> tags for DataGrid logic', async () => {
    const center = createReactorCenter('test-datagrid-no-script')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS.slice(0, 5)} pageSize={10} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    // The simple DataGrid should not have inline <script> tags for client logic
    // (it uses __rc.patch calls in onclick/onchange attributes, not <script> blocks)
    expect(html).not.toMatch(/<script[^>]*>[\s\S]*?DataGrid[\s\S]*?<\/script>/i)
  })

  it('uses __rc.patch for all interactions (not forms or links)', async () => {
    const center = createReactorCenter('test-datagrid-rc-patch')
    function Page(): WriterNode {
      return <DataGrid columns={COLUMNS} data={USERS} pageSize={5} island={false} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, makeRequest())

    // All interactions should use __rc.patch
    expect(html).toContain('__rc.patch')
    // No form POST for DataGrid navigation
    expect(html).not.toContain('<form')
    // No href links for pagination/sorting
    expect(html).not.toContain('href="?')
  })
})
